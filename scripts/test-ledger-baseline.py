"""Use isolated fixture directories, the real tar and gzip, and a simulated Docker engine."""
import importlib.util, unittest, tempfile, json, shutil
from pathlib import Path
from unittest.mock import patch
spec=importlib.util.spec_from_file_location('fixture',Path(__file__).with_name('ledger-baseline.py'))
b=importlib.util.module_from_spec(spec)
spec.loader.exec_module(b)

class Tests(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        b.BASE=Path(tmp.name)
        b.SNAP=b.BASE/'baseline'
        self.d=b.BASE/'session-abcdefgh'
        self.d.mkdir()
        self.names={n:'config_'+n for n in b.NODES}
        self.meta={'images':{n:'test' for n in b.NODES}}
        for n,v in self.names.items():
            (b.BASE/v).mkdir()
            (b.BASE/v/'data').write_text(n)
        self.stopped=False
        for key,val in dict(docker=self.docker,helper=self.helper,tips=lambda m:{'test':[4,'hash']},capacity=lambda n:None).items():
            f=patch.object(b,key,val)
            f.start()
            self.addCleanup(f.stop)
    def docker(self,*args,**kw):
        if args[0]=='run':return '1 /ledger'
        if args[0]=='stop':self.stopped=True;return ''
        if args[0]=='start':self.stopped=False;return ''
        if args[0]=='ps':return ''
        if args[0]=='inspect':return json.dumps([dict(State=dict(Status='exited',ExitCode=0,OOMKilled=False))]*11)
        if args[:2]==('volume','ls'):return ''
        if args[:2]==('volume','create'):
            (b.BASE/args[-1]).mkdir()
            return args[-1]
        raise AssertionError(args)
    def helper(self,image,v,write=False):
        if not write:self.assertTrue(self.stopped)
        return ['tar','-xf' if write else '-cf','-','-C',str(b.BASE/v)]+([] if write else ['.'])
    def test_roundtrip(self):
        b.capture(self.names,self.meta)
        self.assertFalse(self.stopped)
        with self.assertRaises(RuntimeError):b.capture(self.names,self.meta)
        for v in self.names.values():(b.BASE/v/'data').write_text('later')
        b.populate(self.d,self.meta)
        for n,v in self.names.items():
            self.assertEqual((b.BASE/('config_'+self.d.name+'_'+n)/'data').read_text(),n)
            self.assertEqual((b.BASE/v/'data').read_text(),'later')
    def test_corruption(self):
        b.capture(self.names,self.meta)
        with self.assertRaises(RuntimeError):b.populate(self.d,{'images':{}})
        (b.SNAP/(b.NODES[-1]+'.tgz')).write_bytes(b'changed')
        with self.assertRaises(RuntimeError):b.populate(self.d,self.meta)
        self.assertFalse(list(b.BASE.glob('config_session-*')))
    def test_failure_restarts(self):
        with patch.object(b,'stream',side_effect=RuntimeError()):
            with self.assertRaises(RuntimeError):b.capture(self.names,self.meta)
        self.assertFalse(self.stopped)
        self.assertFalse(b.SNAP.exists())
if __name__=='__main__':unittest.main()
