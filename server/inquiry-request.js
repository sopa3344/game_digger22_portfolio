'use strict';

// This transport deliberately does not accept prices or a client-supplied
// session. Validation, authoritative prices, rate limits and persistence are
// enforced again in the single database transaction behind the scoped RPC.
const ORIGIN = 'https://game-digger22-portfolio.vercel.app';
const ENDPOINT = 'https://pcpvfwmsrorquiidzyeu.supabase.co/rest/v1/rpc/portfolio_inquiries_request';
const PUBLISHABLE = 'sb_publishable_PDBG_mBeZ7_2wokByri7CQ_pMx1VO3M';
const COOKIE = '__Host-gdadmin';
const MAX_BYTES = 26000;
const UUID = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;
const STATES = ['new', 'reviewing', 'contacted', 'closed'];
const ADMIN_OPS = ['list', 'get', 'update', 'delete'];
const FIELDS = ['name', 'email', 'company', 'service', 'message', 'schedule', 'budget', 'selections', 'reference', 'consent', 'consentVersion', 'requestId', 'token', 'website'];
const MESSAGES = {
  invalid_input: '입력한 내용을 확인해 주세요.',
  consent_required: '문의 처리를 위한 개인정보 수집과 이용에 동의해 주세요.',
  invalid_token: '접수 준비 정보를 다시 확인한 뒤 시도해 주세요.',
  too_fast: '잠시 후 다시 시도해 주세요.',
  rate_limited: '현재 문의를 접수할 수 없습니다. 잠시 후 다시 시도하거나 이메일로 문의해 주세요.',
  idempotency_conflict: '이전에 보낸 요청과 내용이 다릅니다. 내용을 확인한 뒤 새 문의로 보내주세요.',
  already_removed: '이 접수는 삭제되었습니다. 새로운 문의는 새 접수로 보내주세요.',
  not_found: '문의가 없거나 삭제되었습니다.',
  unauthorized: '다시 로그인해 주세요.',
  unavailable: '접수 결과를 확인하지 못했습니다. 입력 내용을 유지한 채 다시 시도하거나 이메일로 문의해 주세요.'
};

function readBody(body) {
  if (Buffer.isBuffer(body)) body = body.toString('utf8');
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  if (!text || Buffer.byteLength(text, 'utf8') > MAX_BYTES) return {error: 413};
  let value;
  try { value = JSON.parse(text); } catch { return {error: 400}; }
  if (!value || Array.isArray(value) || typeof value !== 'object') return {error: 400};
  return {value};
}

function sessionFromCookie(cookie) {
  if (typeof cookie !== 'string') return '';
  const value = cookie.split(/;\s*/).find(part => part.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1);
  return value && /^[\da-f]{64}$/.test(value) ? value : '';
}

function createInquiryHandler({fetchImpl = fetch, endpoint = ENDPOINT, origin = ORIGIN} = {}) {
  return async function inquiries(req, res) {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    const fail = (status, code = 'invalid_input', field, retryAfter) => {
      const safeCode = Object.hasOwn(MESSAGES, code) ? code : 'invalid_input';
      if (retryAfter) res.setHeader('Retry-After', String(Math.min(7200, Math.max(1, Number(retryAfter) || 1))));
      return res.status(status).json({ok: false, code: safeCode, message: MESSAGES[safeCode], ...(FIELDS.includes(field) ? {field} : {})});
    };
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return fail(405);
    }
    if (req.headers.origin !== origin) return fail(403);
    if (!/^application\/json(?:\s*;|\s*$)/i.test(req.headers['content-type'] || '')) return fail(415);
    if (Number(req.headers['content-length'] || 0) > MAX_BYTES) return fail(413);
    let parsed;
    try { parsed = readBody(req.body); } catch { return fail(400); }
    if (parsed.error) return fail(parsed.error);
    const data = parsed.value;
    if (!['prepare', 'submit', ...ADMIN_OPS].includes(data.op)) return fail(400);
    const payload = {op: data.op};
    if (data.op === 'submit') {
      for (const field of FIELDS) if (Object.hasOwn(data, field)) payload[field] = data[field];
      if (data.consent !== true || data.consentVersion !== '2026-12-22') return fail(400, 'consent_required', 'consent');
      for (const [field, min, max] of [['name', 1, 80], ['email', 3, 254], ['message', 10, 5000]]) {
        if (typeof data[field] !== 'string' || data[field].trim().length < min || data[field].length > max || /\u0000/.test(data[field])) return fail(400, 'invalid_input', field);
      }
      if (typeof data.requestId !== 'string' || !UUID.test(data.requestId)) return fail(400, 'invalid_input', 'requestId');
      if (typeof data.token !== 'string' || !/^[\da-f]{64}$/.test(data.token)) return fail(400, 'invalid_token', 'token');
      if (data.website !== undefined && data.website !== '') return fail(400);
    } else if (ADMIN_OPS.includes(data.op)) {
      payload.session = sessionFromCookie(req.headers.cookie);
      if (!payload.session) return fail(401, 'unauthorized');
      if (data.op === 'list') {
        payload.status = data.status || '';
        payload.limit = data.limit ?? 20;
        if (data.cursor) payload.cursor = data.cursor;
      } else {
        if (typeof data.id !== 'string' || !UUID.test(data.id)) return fail(400);
        payload.id = data.id;
        if (data.op === 'update') {
          if (!STATES.includes(data.status)) return fail(400);
          payload.status = data.status;
        }
      }
    }

    try {
      const response = await fetchImpl(endpoint, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
        headers: {apikey: PUBLISHABLE, 'content-type': 'application/json', accept: 'application/json'},
        body: JSON.stringify({payload})
      });
      if (!response.ok) return fail(503, 'unavailable');
      const result = await response.json();
      if (!result || typeof result !== 'object') return fail(503, 'unavailable');
      if ([400, 401, 404, 409, 410, 429, 503].includes(result.status)) {
        return fail(result.status, result.code, result.field, result.retryAfter);
      }
      if (data.op === 'delete' && result.status === 204) return res.status(204).end();
      if (![200, 201].includes(result.status) || !result.data || typeof result.data !== 'object') return fail(503, 'unavailable');
      const out = result.data;
      if (data.op === 'prepare') {
        if (!/^[\da-f]{64}$/.test(out.token || '') || !Number.isFinite(Date.parse(out.expiresAt))) return fail(503, 'unavailable');
        return res.status(200).json({ok: true, token: out.token, expiresAt: out.expiresAt});
      }
      if (data.op === 'submit') {
        // Never show success for an RPC acknowledgement without a stored receipt.
        if (!UUID.test(out.receiptId || '') || !Number.isFinite(Date.parse(out.receivedAt)) || out.saved !== true) return fail(503, 'unavailable');
        return res.status(result.status).json({ok: true, receiptId: out.receiptId, receivedAt: out.receivedAt, quote: out.quote ?? null, duplicate: out.duplicate === true});
      }
      if (data.op === 'list' && !Array.isArray(out.rows)) return fail(503, 'unavailable');
      if (['get', 'update'].includes(data.op) && !UUID.test(out.id || '')) return fail(503, 'unavailable');
      return res.status(200).json({ok: true, ...out});
    } catch {
      // Do not log bodies, names, addresses, sessions, database errors or receipts.
      return fail(503, 'unavailable');
    }
  };
}

module.exports = {createInquiryHandler, readBody, sessionFromCookie, ORIGIN, STATES};
