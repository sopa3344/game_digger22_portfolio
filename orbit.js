// The home page and downloaded model share one mesh. The poster remains if WebGL is off.
(() => {
  const button = document.querySelector('.sculpture');
  const canvas = button.querySelector('canvas');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const gl = canvas.getContext('webgl', {alpha:true, antialias:true, powerPreference:'low-power'});
  if (!gl) return;
  const vert = `
    attribute vec3 point,normal;
    uniform vec3 angles;
    uniform float lift;
    uniform vec3 hinge;
    varying vec3 n, xyz;
    vec3 rotateModel(vec3 v) {
      vec3 s=sin(angles),c=cos(angles);
      vec3 p=vec3(v.x*c.x+v.z*s.x,v.y,v.z*c.x-v.x*s.x);
      vec3 q=vec3(p.x,p.y*c.y-p.z*s.y,p.z*c.y+p.y*s.y);
      return vec3(q.x*c.z-q.y*s.z,q.x*s.z+q.y*c.z,q.z);
    }
    void main() {
      // Keep the diver and lid articulated about their own pivots at the rim.
      float c=cos(hinge.z), s=sin(hinge.z);
      mat2 twist=mat2(c,s,-s,c);
      vec2 position=twist*(point.xy-hinge.xy)+hinge.xy;
      xyz=rotateModel(vec3(position,point.z));
      n=rotateModel(vec3(twist*normal.xy,normal.z));
      gl_Position=vec4(xyz.xy*1.32+vec2(0.,lift),-xyz.z,1.-.14*xyz.z);
    }`;
  const frag = `
    precision mediump float;
    varying vec3 n,xyz;
    uniform float material;
    float strip(float v, float k){return exp(-k*v*v);}
    void main() {
      vec3 d=normalize(n);
      float x=xyz.x, y=xyz.y, u=d.x, v=d.y, w=max(0.,d.z);
      float lit=max(0.,dot(d,vec3(-.26,.83,.49)));
      float spec=26.*pow(max(0.,1.-w),3.) + 120.*w*strip(v+.33*u-.58+.09*x+.09*y,37.)
          +95.*w*strip(u-.7-.17*v+.07*y,100.) +27.*w*strip(v-.65*x+.25*y+.58,72.)
          +68.*(.53+v*.45)*strip(u+.85,125.);
      float g=13.+lit*19.+5.*v+14.*y-6.*x+spec+8.*w+18.*w*strip(u+.47-.27*y,35.);
      vec3 rgb=vec3(g,g*1.01+1.,g*1.05+3.);
      if(material>1.5) rgb=vec3(136.+84.*lit+51.*w+.45*spec);
      else if(material>.5) rgb=vec3(18.,18.,20.)+16.*lit+.48*spec;
      gl_FragColor=vec4(rgb/255.,1.);
    }`;
  function shader(type,src) {
    const id=gl.createShader(type);
    gl.shaderSource(id,src);
    gl.compileShader(id);
    if(!gl.getShaderParameter(id,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(id));
    return id;
  }
  // Read the uncompressed float3 and ushort accessors in this brand asset.
  function prepare(bytes) {
    const view=new DataView(bytes);
    const length=view.getUint32(12,true);
    const data=JSON.parse(new TextDecoder().decode(new Uint8Array(bytes,20,length)));
    const program=gl.createProgram();
    gl.attachShader(program,shader(gl.VERTEX_SHADER,vert));
    gl.attachShader(program,shader(gl.FRAGMENT_SHADER,frag));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error('WebGL');
    gl.useProgram(program);
    function upload(i) {
      const buffer=gl.createBuffer(), acc=data.accessors[i];
      const stream=data.bufferViews[acc.bufferView];
      gl.bindBuffer(stream.target,buffer);
      gl.bufferData(stream.target,new Uint8Array(bytes,28+length+stream.byteOffset,stream.byteLength),gl.STATIC_DRAW);
      return buffer;
    }
    const parts=data.meshes.map(mesh=>{
      const p=mesh.primitives[0];
      return {name:mesh.name,point:upload(p.attributes.POSITION),normal:upload(p.attributes.NORMAL),
        idx:upload(p.indices),count:data.accessors[p.indices].count,material:p.material};
    });
    const locations=['point','normal'].map(name=>gl.getAttribLocation(program,name));
    const [angles,hinge,material,lift]=['angles','hinge','material','lift'].map(name=>gl.getUniformLocation(program,name));
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.viewport(0,0,canvas.width,canvas.height);
    gl.clearColor(0,0,0,0);
    return (time,dx,dy,press) => {
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.uniform3f(angles,-.225+.18*Math.sin(time*.71)+.39*dx,.11+.048*Math.sin(time*.92)+.16*dy,.026+.043*Math.sin(time*.62));
      gl.uniform1f(lift,.016*Math.sin(time*1.02));
      const dive=.045*Math.sin(2.6*time)+.018*Math.sin(4.3*time);
      for (const part of parts) {
        for (let j=0;j<2;j++) {
          gl.bindBuffer(gl.ARRAY_BUFFER,j?part.normal:part.point);
          gl.enableVertexAttribArray(locations[j]);
          gl.vertexAttribPointer(locations[j],3,gl.FLOAT,false,0,0);
        }
        gl.uniform1f(material,part.material);
        if (part.name==='Diver') gl.uniform3f(hinge,.05,.035,dive-.085*press);
        else if (part.name==='Lid') gl.uniform3f(hinge,.44,-.08,.022+.022*Math.sin(2.6*time-.5)+.12*press);
        else gl.uniform3f(hinge,0,0,0);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,part.idx);
        gl.drawElements(gl.TRIANGLES,part.count,gl.UNSIGNED_SHORT,0);
      }
    };
  }
  let playing=!motion.matches, visible=true, timer=0, time=0, prev=0, dx=0,dy=0,x=0,y=0,press=0,down=false,draw;
  function tick(now) {
    timer=0;
    if (prev && now-prev<30) { timer=requestAnimationFrame(tick); return; }
    const dt=prev?Math.min(now-prev,48):32;
    if(playing) time+=dt*.001;
    const blend=motion.matches ? 1 : 1-Math.exp(-dt/115);
    dx+=(x-dx)*blend;
    dy+=(y-dy)*blend;
    press+=(Number(down)-press)*.63;
    draw(time,dx,dy,press);
    prev=now;
    if(playing || Math.abs(dx-x)+Math.abs(dy-y)+Math.abs(press-Number(down))>.002)
      timer=requestAnimationFrame(tick);
  }
  function wake(){
    if(!timer && visible && !document.hidden && draw) timer=requestAnimationFrame(tick);
  }
  function sync() {
    cancelAnimationFrame(timer);
    timer=prev=0;
    const label=playing?'3D 심볼 일시 정지':'3D 심볼 재생';
    button.setAttribute('aria-label',label);
    button.title=label;
    wake();
  }
  button.addEventListener('click',()=>{playing=!playing;sync();});
  button.addEventListener('pointermove',event=>{
    if(motion.matches || event.pointerType==='touch' || !playing)return;
    const rect=button.getBoundingClientRect();
    x=2*(event.clientX-rect.left)/rect.width-1;
    y=2*(event.clientY-rect.top)/rect.height-1;
    wake();
  });
  button.addEventListener('pointerdown',()=>{down=true;wake();});
  for(const name of ['pointerup','pointerleave','pointercancel','blur']) {
    button.addEventListener(name,()=>{down=false;if(name!=='pointerup')x=y=0;wake();});
  }
  motion.addEventListener('change',()=>{playing=!motion.matches;x=y=0;sync();});
  document.addEventListener('visibilitychange',sync);
  if('IntersectionObserver' in window) new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;sync();}).observe(button);
  function still(){
    draw=null;
    cancelAnimationFrame(timer);
    button.classList.remove('ready');
    button.disabled=true;
    button.setAttribute('aria-label','쓰레기통에 뛰어든 사람을 그린 game_digger22 심볼');
  }
  canvas.addEventListener('webglcontextlost',still);
  fetch('/brand/game_digger22.glb').then(response=>response.arrayBuffer()).then(bytes=>{
    draw=prepare(bytes);
    draw(0,0,0,0);
    button.classList.add('ready');
    button.disabled=false;
    sync();
  }).catch(still);
})();
