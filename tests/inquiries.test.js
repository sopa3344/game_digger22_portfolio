'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const {createInquiryHandler,ORIGIN} = require('../server/inquiry-request');

const REQUEST_ID = '70000000-0000-4000-8000-000000000001';
const RECEIPT_ID = '70000000-0000-4000-8000-000000000002';
const TOKEN = '1'.repeat(64);
const SESSION = '2'.repeat(64);
const NOW = '2026-12-22T06:00:00.000Z';
const submission = () => ({op:'submit',requestId:REQUEST_ID,token:TOKEN,
  name:'기능 검증용 담당자',email:'portfolio-api@example.invalid',message:'실제 연락 대상이 없는 접수 기능 검증입니다.',
  consent:true,consentVersion:'2026-12-22',website:'',selections:['map','three']});
const durableResult = (duplicate=false) => ({status:duplicate?200:201,data:{saved:true,duplicate,
  receiptId:RECEIPT_ID,receivedAt:NOW,quote:{currency:'KRW',total:3850000}}});

async function invoke(body,{rpc=durableResult(),responseOk=true,fetchError,jsonError,headers={},method='POST'}={}) {
  const calls=[];
  const handler=createInquiryHandler({fetchImpl:async(url,options)=>{
    calls.push({url,options,payload:JSON.parse(options.body).payload});
    if(fetchError)throw fetchError;
    return {ok:responseOk,json:async()=>{if(jsonError)throw jsonError;return rpc;}};
  }});
  const req={method,body,headers:{origin:ORIGIN,'content-type':'application/json',...headers}};
  const res={headers:{},statusCode:0,body:undefined,
    setHeader(name,value){this.headers[name.toLowerCase()]=value;},
    status(code){this.statusCode=code;return this;},
    json(value){this.body=value;return this;},
    end(){return this;}};
  await handler(req,res);
  return {res,calls};
}

test('only a persisted receipt produces a successful submission',async()=>{
  const {res,calls}=await invoke(submission());
  assert.equal(res.statusCode,201);
  assert.equal(res.body.ok,true);
  assert.equal(res.body.receiptId,RECEIPT_ID);
  assert.equal(res.body.quote.total,3850000);
  assert.equal(calls.length,1);
  assert.equal(res.body.email,undefined);
  assert.equal(res.body.message,undefined);
  assert.match(res.headers['cache-control'],/no-store/);
});

test('stable idempotent receipts are accepted as existing submissions',async()=>{
  const {res}=await invoke(submission(),{rpc:durableResult(true)});
  assert.equal(res.statusCode,200);
  assert.equal(res.body.receiptId,RECEIPT_ID);
  assert.equal(res.body.duplicate,true);
});

test('a plain upstream acknowledgement cannot masquerade as persistence',async()=>{
  for(const data of [{},{saved:false,receiptId:RECEIPT_ID,receivedAt:NOW},
    {saved:true,receiptId:'invalid',receivedAt:NOW},{saved:true,receiptId:RECEIPT_ID,receivedAt:'invalid'}]) {
    const {res}=await invoke(submission(),{rpc:{status:201,data}});
    assert.equal(res.statusCode,503);
    assert.equal(res.body.ok,false);
    assert.equal(res.body.receiptId,undefined);
  }
});

test('upstream failures, malformed responses and network errors never show success',async()=>{
  for(const options of [{responseOk:false},{rpc:null},{rpc:{status:204}},{jsonError:new Error('invalid_json')},{fetchError:new Error('network_failed')}]) {
    const {res}=await invoke(submission(),options);
    assert.equal(res.statusCode,503);
    assert.equal(res.body.code,'unavailable');
    assert.equal(res.body.ok,false);
  }
});

test('required processing consent blocks the request before the database',async()=>{
  for(const change of [{consent:false},{consent:'true'},{consentVersion:'old'}]) {
    const {res,calls}=await invoke({...submission(),...change});
    assert.equal(res.statusCode,400);
    assert.equal(res.body.code,'consent_required');
    assert.equal(calls.length,0);
  }
});

test('required field limits and honeypot reject invalid intake without logging or forwarding',async()=>{
  for(const change of [{name:''},{email:123},{message:'짧음'},{message:'x'.repeat(5001)},
    {name:'x'.repeat(81)},{name:'bad\u0000name'},{requestId:'invalid'},{token:'invalid'},{website:'https://example.invalid'}]) {
    const {res,calls}=await invoke({...submission(),...change});
    assert.equal(res.statusCode,400);
    assert.equal(calls.length,0);
  }
});

test('client prices, sessions and unrelated data cannot become authoritative fields',async()=>{
  const {res,calls}=await invoke({...submission(),quote:{total:1},total:1,session:SESSION,ip:'192.0.2.1',unrelated:'discard'});
  assert.equal(res.statusCode,201);
  const payload=calls[0].payload;
  for(const key of ['quote','total','session','ip','unrelated'])assert.equal(Object.hasOwn(payload,key),false);
  assert.deepEqual(payload.selections,['map','three']);
});

test('same-origin POST JSON is required',async()=>{
  for(const [options,status] of [[{method:'GET'},405],[{headers:{origin:'https://elsewhere.example.invalid'}},403],
    [{headers:{origin:undefined}},403],[{headers:{'content-type':'text/plain'}},415]]) {
    const {res,calls}=await invoke(submission(),options);
    assert.equal(res.statusCode,status);
    assert.equal(calls.length,0);
  }
});

test('actual byte length is checked even when content-length is absent or wrong',async()=>{
  for(const body of [JSON.stringify({...submission(),message:'가'.repeat(9000)}),{...submission(),message:'가'.repeat(9000)}]) {
    const {res,calls}=await invoke(body,{headers:{'content-length':'1'}});
    assert.equal(res.statusCode,413);
    assert.equal(calls.length,0);
  }
});

test('invalid JSON and non-object bodies never reach the database',async()=>{
  for(const body of ['not_json','null','[]','true']) {
    const {res,calls}=await invoke(body);
    assert.equal(res.statusCode,400);
    assert.equal(calls.length,0);
  }
});

test('preparation validates the issued token and expiry',async()=>{
  const good=await invoke({op:'prepare'},{rpc:{status:200,data:{token:TOKEN,expiresAt:NOW}}});
  assert.equal(good.res.statusCode,200);
  assert.equal(good.res.body.token,TOKEN);
  const bad=await invoke({op:'prepare'},{rpc:{status:200,data:{token:'invalid',expiresAt:NOW}}});
  assert.equal(bad.res.statusCode,503);
});

test('database rate, conflict and removed-receipt errors preserve their meaning',async()=>{
  for(const [status,code] of [[429,'too_fast'],[429,'rate_limited'],[409,'idempotency_conflict'],[410,'already_removed']]) {
    const {res}=await invoke(submission(),{rpc:{status,code,retryAfter:2}});
    assert.equal(res.statusCode,status);
    assert.equal(res.body.code,code);
    assert.equal(res.body.ok,false);
    assert.equal(res.headers['retry-after'],'2');
  }
});

test('upstream diagnostics and contact data are not echoed in errors',async()=>{
  const {res}=await invoke(submission(),{rpc:{status:400,code:'invalid_input',message:'secret',email:'private@example.invalid',session:SESSION,field:'session'}});
  assert.deepEqual(Object.keys(res.body).sort(),['code','message','ok']);
  const text=JSON.stringify(res.body);
  assert.equal(text.includes('secret'),false);
  assert.equal(text.includes('private@example.invalid'),false);
  assert.equal(text.includes(SESSION),false);
});

test('admin operations require the existing HttpOnly cookie, not a body session',async()=>{
  for(const op of ['list','get','update','delete']) {
    const {res,calls}=await invoke({op,id:RECEIPT_ID,status:'reviewing',session:SESSION});
    assert.equal(res.statusCode,401);
    assert.equal(calls.length,0);
  }
});

test('admin listing forwards only its allowlisted fields with the cookie session',async()=>{
  const {res,calls}=await invoke({op:'list',status:'new',limit:20,session:'spoofed',name:'discard'},
    {headers:{cookie:'other=value; __Host-gdadmin='+SESSION},rpc:{status:200,data:{rows:[],nextCursor:null,counts:{total:0}}}});
  assert.equal(res.statusCode,200);
  assert.deepEqual(calls[0].payload,{op:'list',session:SESSION,status:'new',limit:20});
});

test('admin read, status updates and durable deletion retain their response semantics',async()=>{
  const headers={cookie:'__Host-gdadmin='+SESSION};
  const detail=await invoke({op:'get',id:RECEIPT_ID},{headers,rpc:{status:200,data:{id:RECEIPT_ID,name:'검증용 담당자'}}});
  assert.equal(detail.res.statusCode,200);
  const updated=await invoke({op:'update',id:RECEIPT_ID,status:'reviewing'},{headers,rpc:{status:200,data:{id:RECEIPT_ID,status:'reviewing',updatedAt:NOW}}});
  assert.equal(updated.res.body.status,'reviewing');
  const invalid=await invoke({op:'update',id:RECEIPT_ID,status:'invented'},{headers});
  assert.equal(invalid.res.statusCode,400);
  assert.equal(invalid.calls.length,0);
  const deleted=await invoke({op:'delete',id:RECEIPT_ID},{headers,rpc:{status:204}});
  assert.equal(deleted.res.statusCode,204);
  assert.equal(deleted.res.body,undefined);
});

test('front-end selection prices match the authoritative database catalogue',()=>{
  const root=path.join(__dirname,'..');
  const html=readFileSync(path.join(root,'index.html'),'utf8');
  const sql=readFileSync(path.join(root,'supabase/portfolio-inquiries.sql'),'utf8');
  const browser=[...html.matchAll(/<input\b[^>]*value="([a-z]+)"[^>]*data-price="(\d+)"[^>]*data-label="([^"]+)"/g)]
    .map(([,id,amount,label])=>({id,amount:Number(amount),label})).sort((a,b)=>a.id.localeCompare(b.id));
  const database=[...sql.matchAll(/\('([a-z]+)','([^']+)',(\d+),'(?:game|show|web|film)','(?:game|show|film)?',\d+\)/g)]
    .map(([,id,label,amount])=>({id,amount:Number(amount),label})).sort((a,b)=>a.id.localeCompare(b.id));
  assert.equal(browser.length,12);
  assert.deepEqual(database,browser);
});
