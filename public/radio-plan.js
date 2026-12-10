// Illustrative coverage diagram. Runtime measurements come from the operations API.
(() => {
  const canvas = document.getElementById('radioPlan');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  function draw() {
    const {width, height} = canvas.getBoundingClientRect();
    if (!width || !height) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    const scale = Math.min(width / 380, height / 180);
    ctx.setTransform(scale * ratio, 0, 0, scale * ratio, width * ratio / 2, height * ratio * 0.54);
    function project(x, y) { return [(x - y) * 22, (x + y) * 8]; }
    function line(from, to, color) {
      ctx.beginPath(); ctx.moveTo(...from); ctx.lineTo(...to);
      ctx.strokeStyle = color; ctx.stroke();
    }
    for (let i = -6; i <= 6; i++) {
      line(project(i,-6), project(i,6), '#255658');
      line(project(-6,i), project(6,i), '#255658');
    }
    const sites = [[-4,-2],[-2,-4],[0,-2],[-3,1],[2,-3],[1,2],[4,0],[3,4]];
    sites.forEach(([x,y], i) => {
      const [px,py] = project(x,y);
      for (const radius of [12,23,34]) {
        ctx.beginPath(); ctx.ellipse(px,py,radius,radius*.37,0,0,Math.PI*2);
        ctx.strokeStyle = 'rgba(121,230,198,' + (0.5-radius/100) + ')'; ctx.stroke();
      }
      const top = py - 15 - (i%3)*6;
      line([px,py], [px,top], '#93e3c9');
      ctx.fillStyle = '#bcf783'; ctx.beginPath(); ctx.arc(px,top,3,0,Math.PI*2); ctx.fill();
    });
  }
  new ResizeObserver(draw).observe(canvas);
})();
