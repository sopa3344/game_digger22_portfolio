'use strict';

// The public PostgREST key can only call the scoped RPC. Sessions are issued and
// checked inside the database, and never returned to the browser's JavaScript.
const endpoint = 'https://pcpvfwmsrorquiidzyeu.supabase.co/rest/v1/rpc/portfolio_request';
const publishable = 'sb_publishable_PDBG_mBeZ7_2wokByri7CQ_pMx1VO3M';
const origin = 'https://game-digger22-portfolio.vercel.app';
const cookieName = '__Host-gdadmin';
const sessionCookie = (value, time) =>
  cookieName + '=' + value + '; Max-Age=' + time + '; Path=/; HttpOnly; Secure; SameSite=Strict';
const link = row => ({...row,url:origin + '/?via=' + row.id + '#package-' + row.product});

module.exports = async function insights(req,res) {
  res.setHeader('Cache-Control','private, no-store, max-age=0');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('X-Robots-Tag','noindex');
  const stop = code => res.status(code).end();
  if (req.method !== 'POST') return stop(405);
  if (req.headers.origin !== origin) return stop(403);
  if (!(req.headers['content-type'] || '').startsWith('application/json')) return stop(415);
  if (Number(req.headers['content-length']||0) > 1800) return stop(413);
  let data;
  try {data = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;}catch{return stop(400);}
  if (!data || !['login','logout','load','record','create','remove'].includes(data.op)) return stop(400);
  const session = (req.headers.cookie || '').split(/;\s*/).find(x=>x.startsWith(cookieName+'='))?.slice(cookieName.length+1);
  const clean = v => typeof v === 'string' ? v.trim() : '';
  const authorized = session && /^[\da-f]{64}$/.test(session);
  const args = {op:data.op,token: authorized ? session : ''};
  if (data.op==='login') {
    args.token=clean(data.key);
    if (!/^[\da-f]{48}$/.test(args.token)) return stop(401);
  } else if (data.op==='record') {
    args.action=clean(data.action);
    args.product=clean(data.product);
    args.via=clean(data.via);
    if (data.consent === true && ['mail','copy'].includes(args.action)) {
      args.company=clean(data.company);
      args.consent=true;
    }
  } else {
    if (data.op==='logout') res.setHeader('Set-Cookie',sessionCookie('',0));
    if(!authorized) return stop(data.op==='logout'?204:401);
    if(data.op==='create'){args.company=clean(data.company);args.product=clean(data.product);}
    if(data.op==='remove')args.id=clean(data.id);
  }
  if (Buffer.byteLength(JSON.stringify(args))>1550) return stop(400);
  try {
    const r=await fetch(endpoint,{
      method:'POST',signal:AbortSignal.timeout(8500),redirect:'error',
      headers:{apikey:publishable,'content-type':'application/json','accept':'application/json'},
      body:JSON.stringify({payload:args})
    });
    if(!r.ok) return stop(502);
    const out=await r.json();
    if (data.op==='logout') return stop(204);
    if (out.status===401) return stop(401);
    if (out.status===204) return stop(204);
    if(out.status!==200) return stop(out.status===400?400:502);
    if (data.op==='login') {
      if(!/^[\da-f]{64}$/.test(out.session))return stop(502);
      res.setHeader('Set-Cookie',sessionCookie(out.session,28800));
      return stop(204);
    }
    if (data.op==='load') return res.status(200).json({rows:out.data.rows,links:out.data.links.map(link)});
    if (data.op==='create') return res.status(200).json(link(out.data));
    return stop(400);
  } catch {return stop(503);}
};

