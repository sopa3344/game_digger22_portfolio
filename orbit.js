// The two loops are a play button and its orbit. The SVG stays in place without canvas.
(() => {
  const control = document.querySelector('.sculpture');
  const canvas = control.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const {PI, sin, cos, hypot} = Math;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const tau = 2 * PI;
  const n = 240;
  const radius = 7.5;
  const circle = Array.from({length:n},(_,i)=>[138*cos(i*tau/n),138*sin(i*tau/n)]);
  // Quadratic corners and straight tangents give the triangle a continuous surface.
  const points = [[-66,-117],[132,0],[-66,117]];
  const mix = (a,b,t) => a.map((x,i)=>x*(1-t)+b[i]*t);
  const tri = [];
  points.forEach((p,i)=>{
    const q=points[(i+1)%3], r=points[(i+2)%3];
    const a=mix(p,q,.19), b=mix(p,q,.81), c=mix(q,r,.19);
    for(let k=0;k<48;k++) tri.push(mix(a,b,k/48));
    for(let k=0;k<32;k++) tri.push(mix(mix(b,q,k/32),mix(q,c,k/32),k/32));
  });
  // Orthographic projection, with a soft strip light reflected along each tube.
  function turn([x,y],tilt,angle) {
    const v = y*cos(tilt);
    return [x*cos(angle)-v*sin(angle),x*sin(angle)+v*cos(angle),y*sin(tilt)];
  }
  function draw(t) {
    const lines = [];
    function loop(curve,tilt,angle) {
      const p = curve.map(pt=>turn(pt,tilt,angle));
      p.forEach((a,i)=>{
        const b=p[(i+1)%p.length];
        lines.push({a,b,depth:(a[2]+b[2])*.5});
      });
    }
    loop(circle,1.18+.15*sin(t*.83),-.38+.43*sin(t*.64));
    loop(tri,-.23+.34*sin(t*.89),.14*sin(t*.69));
    lines.sort((a,b)=>a.depth-b.depth);
    ctx.setTransform(canvas.width/310,0,0,canvas.height/310,canvas.width/2,canvas.height/2);
    ctx.clearRect(-155,-155,310,310);
    ctx.lineWidth=2*radius;
    ctx.lineCap='round';
    for(const {a,b,depth} of lines){
      const dx=b[0]-a[0], dy=b[1]-a[1], len=hypot(dx,dy);
      if(len<.01) continue;
      const x=-dy/len, y=dx/len;
      const light=-(.35*x+.88*y);
      const spec=.5+light*.27;
      const base=13+depth*.033;
      const gray=v=>'rgb('+[v,v,v].join(',')+')';
      const g=ctx.createLinearGradient(a[0]-x*radius,a[1]-y*radius,a[0]+x*radius,a[1]+y*radius);
      g.addColorStop(0,gray(9));
      g.addColorStop(spec-.18,gray(base+4));
      g.addColorStop(spec,gray(base+17+Math.abs(light)*22));
      g.addColorStop(spec+.17,gray(base+5));
      g.addColorStop(1,gray(7));
      ctx.strokeStyle=g;
      ctx.beginPath();ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);ctx.stroke();
    }
  }
  let visible=true, enabled=!motion.matches, timer=0, elapsed=0, last=0;
  function tick(now) {
    if(!last || now-last>=32) {
      if(last) elapsed+=Math.min(65,now-last);
      draw(elapsed/1000);
      last=now;
    }
    timer=requestAnimationFrame(tick);
  }
  function sync() {
    cancelAnimationFrame(timer);
    last=0;
    control.setAttribute('aria-label',enabled?'그래픽 일시 정지':'그래픽 재생');
    control.title=control.getAttribute('aria-label');
    if (enabled && visible && !document.hidden) timer=requestAnimationFrame(tick);
  }
  draw(0);
  control.classList.add('ready');
  control.disabled=false;
  control.addEventListener('click',()=>{ enabled=!enabled;sync(); });
  motion.addEventListener('change',()=>{enabled=!motion.matches;sync();});
  document.addEventListener('visibilitychange',sync);
  new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;sync();}).observe(control);
  sync();
})();
