"""Private, offline, single-host lab baseline. Invoked under both maintenance locks."""
import hashlib, json, os, re, shutil, subprocess as sp, sys, tempfile, time
from pathlib import Path
from datetime import datetime, timezone

BASE=Path('/root/6g-ledger-sessions')
SNAP=BASE/'baseline'
NODES=[x+'.example.com' for x in ['orderer','orderer2','orderer3']+['peer0.org%d'%i for i in range(1,9)]]
MIB=1024**2

def require(test,reason):
    if not test: raise RuntimeError(reason)

def run(*a,timeout=120):
    return sp.check_output(a,text=True,timeout=timeout).strip()

def docker(*args,**kw):
    return run('docker',*args,**kw)

def digest(p):
    with open(p,'rb') as f: return hashlib.file_digest(f,'sha256').hexdigest()

def topology():
    items=json.loads(docker('inspect',*NODES))
    cfg=json.loads(docker('compose','-p','config','--profile','raft','-f','config/docker-compose.yml','config','--format','json'))
    names={}
    images={}
    for i,n in enumerate(NODES):
        x=items[i]
        dst='/var/hyperledger/production'+('/orderer' if i<3 else '')
        mount,=[m for m in x['Mounts'] if m['Destination']==dst and m['Type']=='volume']
        require(x['Name']=='/'+n and x['State']['Running'] and mount['Name']==cfg['volumes'][n]['name'],'unexpected node '+n)
        require(not any(m['Destination'].startswith(dst+'/') for m in x['Mounts']),'nested volume')
        require(docker('image','inspect','--format','{{.Id}}',cfg['services'][n]['image'])==x['Image'],'image drift')
        require(docker('ps','-a','--filter','volume='+mount['Name'],'--format','{{.Names}}')==n,'shared volume')
        names[n]=mount['Name']
        images[n]=x['Image']
    require(len(set(names.values()))==11,'shared volume')
    channels=run('node','-p','require("./server/c-ledger").channels.sort().join(" ")').split()
    require(len(set(channels))==20 and all(re.fullmatch('[a-z0-9]+',c) for c in channels),'channels')
    artifacts={c:digest(Path('config/channel-artifacts')/(c+'.block')) for c in channels+['genesis']}
    return names,dict(images=images,artifacts=artifacts,core=digest('config/core.yaml'))

def tips(meta):
    result={}
    for i,n in enumerate(NODES[3:],1):
        tls='/etc/hyperledger/fabric'
        args=['exec','-e','CORE_PEER_LOCALMSPID=org%dMSP'%i,'-e','CORE_PEER_MSPCONFIGPATH='+tls+'/admin-msp',
              '-e','CORE_PEER_ADDRESS='+n+':'+str(6051+i*1000),'-e','CORE_PEER_TLS_ENABLED=true',
              '-e','CORE_PEER_TLS_ROOTCERT_FILE='+tls+'/tls/ca.crt',n,'peer']
        packages=sorted(x['package_id'] for x in json.loads(docker(*args,'lifecycle','chaincode','queryinstalled','--output','json'))['installed_chaincodes'])
        require(packages,'no installed packages')
        result[n]=packages
        for c in meta['artifacts']:
            if c=='genesis': continue
            raw=docker(*args,'channel','getinfo','-c',c,timeout=25)
            row=json.loads(raw[raw.index('{'):])
            pair=[row['height'],row['currentBlockHash']]
            require(pair[0]>0 and pair[1] and result.setdefault(c,pair)==pair,'peers disagree: '+c)
    return result

def verify_live(meta,expected):
    for attempt in range(12):
        try:
            require(tips(meta)==expected,'changed ledger tips or packages')
            return
        except (sp.SubprocessError,ValueError,KeyError,RuntimeError):
            if attempt==11: raise
            time.sleep(8)

def helper(image,v,write=False):
    return ['docker','run','--rm','--pull=never','--network=none','--read-only','--user','0','-i',
            '--mount','type=volume,source='+v+',target=/ledger,volume-nocopy'+('' if write else ',readonly'),
            '--entrypoint','tar',image,'-xf' if write else '-cf','-','-C','/ledger']+([] if write else ['.'])

def stream(first,second,out):
    with sp.Popen(first,stdin=sp.DEVNULL,stdout=sp.PIPE) as p:
        try: q=sp.run(second,stdin=p.stdout,stdout=out,check=True)
        finally: p.stdout.close()
        require(p.wait()==0,'pipeline error')

def capacity(size):
    require(shutil.disk_usage(BASE).free>size+2048*MIB,'insufficient workspace')

def capture(names,meta):
    require(not SNAP.exists(),'already captured')
    image=meta['images'][NODES[3]]
    sizes={n:int(docker('run','--rm','--pull=never','--network=none','--user','0','--mount',
                 'type=volume,source='+v+',target=/ledger,readonly,volume-nocopy','--entrypoint','du',image,'-sk','/ledger').split()[0])*1024 for n,v in names.items()}
    capacity(sum(sizes.values()))
    expected=tips(meta)
    stage=Path(tempfile.mkdtemp(dir=BASE,prefix='.capture-'))
    try:
        try:
            docker('stop','-t','90',*NODES,timeout=1200)
            for x in json.loads(docker('inspect',*NODES)):
                require(x['State']['Status']=='exited' and x['State']['ExitCode'] in (0,143) and not x['State']['OOMKilled'],'unclean shutdown')
            for n,v in names.items():
                require(not docker('ps','-q','--filter','volume='+v),'volume in use')
                archive=stage/(n+'.tgz')
                with archive.open('xb') as f: stream(helper(image,v),['gzip','-1'],f)
                sp.run(['tar','-tzf',archive],stdout=sp.DEVNULL,check=True)
        finally:
            docker('start',*NODES,timeout=600)
        verify_live(meta,expected)
        record=dict(topology=meta,tips=expected,created=datetime.now(timezone.utc).isoformat(),
                    size=sum(p.stat().st_size for p in stage.glob('*.tgz')),required=sum(sizes.values()),
                    sums={n:digest(stage/(n+'.tgz')) for n in NODES})
        (stage/'manifest.json').write_text(json.dumps(record))
        stage.rename(SNAP)
    finally:
        if stage.exists():shutil.rmtree(stage)

def manifest(meta):
    data=json.loads((SNAP/'manifest.json').read_text())
    require(data['topology']==meta and set(data['sums'])==set(NODES),'baseline topology mismatch')
    for n in NODES:
        require(digest(SNAP/(n+'.tgz'))==data['sums'][n],'archive changed '+n)
    return data

def populate(d,meta):
    require(d.parent==BASE and re.fullmatch('session-[a-zA-Z0-9]{8}',d.name),'session')
    data=manifest(meta)
    capacity(data['required'])
    made=[]
    try:
        for n in NODES:
            v='config_'+d.name+'_'+n
            require(v not in docker('volume','ls','-q').splitlines(),'name conflict')
            require(docker('volume','create','--label','com.docker.compose.project=config','--label',
                 'com.docker.compose.volume='+n,'--label','lab.baseline='+d.name,v)==v,'volume creation')
            made.append(v)
            stream(['gzip','-dc',SNAP/(n+'.tgz')],helper(meta['images'][NODES[3]],v,True),sp.DEVNULL)
        (d/'baseline').touch()
    except Exception:
        for v in made:
            if json.loads(docker('volume','inspect',v))[0]['Labels'].get('lab.baseline')==d.name: docker('volume','rm',v)
        raise

if __name__=='__main__':
    os.umask(0o077)
    os.chdir('/root/6g-network-raft')
    require(os.geteuid()==0 and not BASE.is_symlink(),'root only')
    mode=sys.argv[1]
    if mode!='plan':
        require(run('systemctl','show','dashboard.service','-p','ActiveState','--value')=='inactive','dashboard active')
        for fd in (8,9):os.fstat(fd)
    names,meta=topology()
    if mode=='capture':capture(names,meta)
    elif mode=='populate':populate(Path(sys.argv[2]),meta)
    elif mode=='verify':
        session=Path((BASE/'current').read_text().strip()).name
        require(all(v=='config_'+session+'_'+n for n,v in names.items()),'volume switch incomplete')
        verify_live(meta,manifest(meta)['tips'])
    elif mode=='plan':print('Baseline preflight',len(names),'volumes',len(meta['artifacts'])-1,'channels')
    else: raise ValueError(mode)
