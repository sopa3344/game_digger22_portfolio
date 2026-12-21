'use strict';
(() => {
  const post = async (op,fields={})=>{
    const r=await fetch('/api/insights',{method:'POST', referrerPolicy:'same-origin',cache:'no-store',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify({op,...fields})});
    if(!r.ok)throw Object.assign(new Error('요청을 처리하지 못했습니다.'),{status:r.status});
    if(r.status!==204) return r.json();
  };
  window.diggerAdmin=Object.freeze({
    load:()=>post('load'), login:key=>post('login',{key}), logout:()=>post('logout'),
    create:(company,product)=>post('create',{company,product}), remove:id=>post('remove',{id})
  });
})();
