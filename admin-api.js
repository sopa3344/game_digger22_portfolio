'use strict';
(() => {
  const post = async (op,fields={})=>{
    const r=await fetch('/api/insights',{method:'POST', referrerPolicy:'same-origin',cache:'no-store',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify({op,...fields})});
    if(!r.ok)throw Object.assign(new Error('요청을 처리하지 못했습니다.'),{status:r.status});
    if(r.status!==204) return r.json();
  };
  const inquiry = async (op,fields={})=>{
    const r=await fetch('/api/inquiries',{method:'POST',referrerPolicy:'same-origin',cache:'no-store',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify({op,...fields})});
    if(!r.ok)throw Object.assign(new Error('문의 요청을 처리하지 못했습니다.'),{status:r.status});
    if(r.status===204)return;
    const result=await r.json();
    if(result?.ok!==true)throw Object.assign(new Error('문의 결과를 확인하지 못했습니다.'),{status:503});
    return result;
  };
  window.diggerAdmin=Object.freeze({
    load:()=>post('load'), login:key=>post('login',{key}), logout:()=>post('logout'),
    create:(company,product)=>post('create',{company,product}), remove:id=>post('remove',{id}),
    inquiries:(status='',cursor=null)=>inquiry('list',{status,limit:20,...(cursor?{cursor}:{})}),
    inquiry:id=>inquiry('get',{id}),
    updateInquiry:(id,status)=>inquiry('update',{id,status}),
    deleteInquiry:id=>inquiry('delete',{id})
  });
})();
