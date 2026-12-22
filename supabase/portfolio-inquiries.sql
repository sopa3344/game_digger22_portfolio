-- Apply to the existing portfolio project pcpvfwmsrorquiidzyeu.
-- No new project, secret, paid service or public table is required.
-- The public RPC is SECURITY INVOKER, matching portfolio_request.
-- All validation and writes happen inside the private, scoped handler.
begin;

create table if not exists gd_private.inquiries (
  id uuid primary key default extensions.gen_random_uuid(),
  request_id uuid not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '90 days'),
  status text not null default 'new' check (status in ('new','reviewing','contacted','closed')),
  contact_name text not null check (char_length(contact_name) between 1 and 80),
  email text not null check (char_length(email) between 3 and 254),
  company text not null default '' check (char_length(company) <= 80),
  service text not null default '' check (char_length(service) <= 80),
  message text not null check (char_length(message) between 10 and 5000),
  requested_schedule text not null default '' check (char_length(requested_schedule) <= 160),
  budget_text text not null default '' check (char_length(budget_text) <= 160),
  reference_project jsonb,
  selected_items jsonb not null default '[]'::jsonb,
  quote jsonb,
  consent_given boolean not null check (consent_given),
  consent_version text not null,
  consent_at timestamptz not null default now()
);
create index if not exists inquiries_recent_idx on gd_private.inquiries (created_at desc, id desc);
create index if not exists inquiries_status_recent_idx on gd_private.inquiries (status, created_at desc, id desc);
create index if not exists inquiries_expiry_idx on gd_private.inquiries (expires_at);

create table if not exists gd_private.inquiry_challenges (
  fingerprint bytea primary key,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  consumed_at timestamptz
);
create index if not exists inquiry_challenges_expiry_idx on gd_private.inquiry_challenges (expires_at);

-- Receipts make uncertain network retries idempotent. They contain no name,
-- address or message. A deletion clears the body fingerprint and saved quote.
create table if not exists gd_private.inquiry_receipts (
  request_id uuid primary key,
  inquiry_id uuid not null,
  token_fingerprint bytea not null,
  body_fingerprint bytea,
  receipt jsonb not null,
  removed boolean not null default false,
  expires_at timestamptz not null
);
create index if not exists inquiry_receipts_inquiry_idx on gd_private.inquiry_receipts (inquiry_id);
create index if not exists inquiry_receipts_expiry_idx on gd_private.inquiry_receipts (expires_at);

create table if not exists gd_private.inquiry_rate_windows (
  bucket text not null,
  starts_at timestamptz not null,
  hits integer not null default 0 check (hits >= 0),
  expires_at timestamptz not null,
  primary key (bucket, starts_at)
);
create index if not exists inquiry_rate_windows_expiry_idx on gd_private.inquiry_rate_windows (expires_at);

alter table gd_private.inquiries enable row level security;
alter table gd_private.inquiry_challenges enable row level security;
alter table gd_private.inquiry_receipts enable row level security;
alter table gd_private.inquiry_rate_windows enable row level security;
revoke all on gd_private.inquiries, gd_private.inquiry_challenges,
  gd_private.inquiry_receipts, gd_private.inquiry_rate_windows from public, anon, authenticated;

create or replace function gd_private.cleanup_inquiries()
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from gd_private.inquiries where expires_at <= now();
  delete from gd_private.inquiry_receipts where expires_at <= now();
  delete from gd_private.inquiry_challenges where expires_at <= now();
  delete from gd_private.inquiry_rate_windows where expires_at <= now();
end;
$$;
revoke all on function gd_private.cleanup_inquiries() from public, anon, authenticated;

create or replace function gd_private.inquiry_quote(selection jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  n integer;
  unique_n integer;
  unknown_n integer;
  conflict_n integer;
  result jsonb;
  package_key text;
  package_name text;
  delivery_note text;
begin
  if jsonb_typeof(selection) <> 'array' then
    raise exception using errcode = '22023', message = 'invalid_selection';
  end if;
  n := jsonb_array_length(selection);
  if n = 0 then return null; end if;
  if n > 6 or exists(select 1 from jsonb_array_elements(selection) e where jsonb_typeof(e) <> 'string') then
    raise exception using errcode = '22023', message = 'invalid_selection';
  end if;
  select count(distinct value) into unique_n from jsonb_array_elements_text(selection);
  if unique_n <> n then raise exception using errcode = '22023', message = 'invalid_selection'; end if;

  with catalog(id, label, amount, service, exclusive_group, position) as (values
    ('brand','기존 게임에 브랜드 적용',900000,'game','game',1),
    ('custom','제품 맞춤 게임',3000000,'game','game',2),
    ('control','맞춤 게임과 운영 기능',4500000,'game','game',3),
    ('onsite','현장 운영 총괄',500000,'show','show',4),
    ('small','소형 전시 기획',1500000,'show','show',5),
    ('full','전시 전체 기획',3000000,'show','show',6),
    ('page','행사 안내 페이지',1000000,'web','',7),
    ('map','부스 검색 지도',2800000,'web','',8),
    ('dashboard','운영 대시보드',4000000,'web','',9),
    ('edit','제공 영상 편집',150000,'film','film',10),
    ('one','한 팀 인터뷰',450000,'film','film',11),
    ('three','세 팀 인터뷰',1050000,'film','film',12)
  ), chosen as (
    select c.* from catalog c join jsonb_array_elements_text(selection) s on s.value = c.id
  )
  select n - count(*),
    (select count(*) from (select exclusive_group from chosen where exclusive_group <> '' group by exclusive_group having count(*) > 1) conflicts),
    jsonb_build_object('currency','KRW','pricingVersion','2026-12-22','total',sum(amount),
      'items',jsonb_agg(jsonb_build_object('id',id,'label',label,'amount',amount,'service',service) order by position),
      'note','예상 시작가입니다. 세금과 실비는 별도이며 최종 범위와 일정, 금액은 협의합니다.')
  into unknown_n, conflict_n, result from chosen;
  if unknown_n <> 0 or conflict_n <> 0 then
    raise exception using errcode = '22023', message = 'invalid_selection';
  end if;

  if n = 1 and selection @> '["custom"]'::jsonb then
    package_key := 'popup'; package_name := '30초 제품 체험 게임';
    delivery_note := '테스트 제품과 브랜드 자료를 받고 조작 방식을 정한 뒤 약 15영업일';
  elsif n = 1 and selection @> '["one"]'::jsonb then
    package_key := 'reel'; package_name := '개발자 인터뷰 릴스';
    delivery_note := '촬영을 마치고 공개 가능한 게임 영상과 로고를 받은 뒤 약 5영업일';
  elsif n = 2 and selection @> '["map","three"]'::jsonb then
    package_key := 'expo'; package_name := '전시 지도와 릴스 3편';
    delivery_note := '최종 도면과 부스 정보를 받고 사전 촬영을 마친 뒤 약 15영업일';
  end if;
  if package_key is not null then
    result := result || jsonb_build_object('packageKey',package_key,'packageName',package_name,'schedule',delivery_note);
  end if;
  if selection @> '["map","three"]'::jsonb then
    result := result || jsonb_build_object('included','인터뷰한 세 팀의 부스별 링크와 QR 이미지 3종 포함');
  end if;
  return result;
end;
$$;
revoke all on function gd_private.inquiry_quote(jsonb) from public, anon, authenticated;

create or replace function gd_private.handle_inquiry_request(payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  operation text := payload->>'op';
  t_now timestamptz := clock_timestamp();
  sk text;
  form_token text;
  token_fp bytea;
  body_fp bytea;
  request_uuid uuid;
  inquiry_uuid uuid;
  v_name text;
  v_email text;
  v_company text;
  v_service text;
  v_message text;
  v_schedule text;
  v_budget text;
  v_reference jsonb;
  v_selection jsonb;
  v_quote jsonb;
  v_clean jsonb;
  v_receipt gd_private.inquiry_receipts%rowtype;
  v_challenge gd_private.inquiry_challenges%rowtype;
  v_row gd_private.inquiries%rowtype;
  field_name text;
  rate record;
  hits integer;
  email_key text;
  v_status text;
  v_limit integer := 20;
  cursor_at timestamptz;
  cursor_id uuid;
  v_rows jsonb;
  v_next jsonb := null;
  v_last jsonb;
  v_counts jsonb;
begin
  if jsonb_typeof(payload) <> 'object' or pg_column_size(payload) > 26000
    or operation is null or operation not in ('prepare','submit','list','get','update','delete') then
    return jsonb_build_object('status',400,'code','invalid_input');
  end if;

  if operation in ('list','get','update','delete') then
    sk := coalesce(payload->>'session','');
    if length(sk) <> 64 or sk !~ '^[0-9a-f]{64}$' or not exists (
      select 1 from gd_private.sessions s
      where s.fingerprint = extensions.digest(sk,'sha256') and s.expires > t_now
    ) then return jsonb_build_object('status',401,'code','unauthorized'); end if;
  end if;

  if operation = 'prepare' then
    -- Serialize the tiny public intake workload so rate counters and one-time
    -- tokens stay consistent even when requests arrive at the same instant.
    perform pg_advisory_xact_lock(20261222, 7281);
    perform gd_private.cleanup_inquiries();
    for rate in select * from (values
      ('prepare-hour',date_trunc('hour',t_now),120,date_trunc('hour',t_now)+interval '1 hour'),
      ('prepare-day',date_trunc('day',t_now),500,date_trunc('day',t_now)+interval '1 day')
    ) as r(bucket,starts_at,maximum,expires_at) loop
      select w.hits into hits from gd_private.inquiry_rate_windows w where w.bucket = rate.bucket and w.starts_at = rate.starts_at;
      if coalesce(hits,0) >= rate.maximum then
        return jsonb_build_object('status',429,'code','rate_limited','retryAfter',3600);
      end if;
    end loop;
    for rate in select * from (values
      ('prepare-hour',date_trunc('hour',t_now),date_trunc('hour',t_now)+interval '1 hour'),
      ('prepare-day',date_trunc('day',t_now),date_trunc('day',t_now)+interval '1 day')
    ) as r(bucket,starts_at,expires_at) loop
      insert into gd_private.inquiry_rate_windows(bucket,starts_at,hits,expires_at)
      values (rate.bucket,rate.starts_at,1,rate.expires_at)
      on conflict (bucket,starts_at) do update set hits = gd_private.inquiry_rate_windows.hits + 1;
    end loop;
    form_token := encode(extensions.gen_random_bytes(32),'hex');
    insert into gd_private.inquiry_challenges(fingerprint,created_at,expires_at)
    values (extensions.digest(form_token,'sha256'),t_now,t_now+interval '2 hours');
    return jsonb_build_object('status',200,'data',jsonb_build_object('token',form_token,'expiresAt',t_now+interval '2 hours'));
  end if;

  if operation = 'submit' then
    if payload->'consent' is distinct from 'true'::jsonb or payload->>'consentVersion' is distinct from '2026-12-22' then
      return jsonb_build_object('status',400,'code','consent_required','field','consent');
    end if;
    if payload ? 'website' and (jsonb_typeof(payload->'website') <> 'string' or payload->>'website' <> '') then
      return jsonb_build_object('status',400,'code','invalid_input');
    end if;
    foreach field_name in array array['name','email','message'] loop
      if not (payload ? field_name) or jsonb_typeof(payload->field_name) <> 'string' then
        return jsonb_build_object('status',400,'code','invalid_input','field',field_name);
      end if;
    end loop;
    foreach field_name in array array['company','service','schedule','budget'] loop
      if payload ? field_name and jsonb_typeof(payload->field_name) <> 'string' then
        return jsonb_build_object('status',400,'code','invalid_input','field',field_name);
      end if;
    end loop;
    v_name := btrim(payload->>'name');
    v_email := lower(btrim(payload->>'email'));
    v_company := btrim(coalesce(payload->>'company',''));
    v_service := btrim(coalesce(payload->>'service',''));
    v_message := btrim(replace(replace(payload->>'message',E'\r\n',E'\n'),E'\r',E'\n'));
    v_schedule := btrim(coalesce(payload->>'schedule',''));
    v_budget := btrim(coalesce(payload->>'budget',''));
    if char_length(v_name) not between 1 and 80 or v_name ~ '[[:cntrl:]]' then
      return jsonb_build_object('status',400,'code','invalid_input','field','name');
    end if;
    if char_length(v_email) not between 3 and 254 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' or v_email ~ '[[:cntrl:]]' then
      return jsonb_build_object('status',400,'code','invalid_input','field','email');
    end if;
    if char_length(v_message) not between 10 and 5000 or translate(v_message,E'\n\t','') ~ '[[:cntrl:]]' then
      return jsonb_build_object('status',400,'code','invalid_input','field','message');
    end if;
    if char_length(v_company) > 80 or v_company ~ '[[:cntrl:]]' then
      return jsonb_build_object('status',400,'code','invalid_input','field','company');
    end if;
    if char_length(v_service) > 80 or v_service ~ '[[:cntrl:]]' then
      return jsonb_build_object('status',400,'code','invalid_input','field','service');
    end if;
    if char_length(v_schedule) > 160 or v_schedule ~ '[[:cntrl:]]' then
      return jsonb_build_object('status',400,'code','invalid_input','field','schedule');
    end if;
    if char_length(v_budget) > 160 or v_budget ~ '[[:cntrl:]]' then
      return jsonb_build_object('status',400,'code','invalid_input','field','budget');
    end if;
    if coalesce(payload->>'requestId','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      return jsonb_build_object('status',400,'code','invalid_input','field','requestId');
    end if;
    request_uuid := (payload->>'requestId')::uuid;
    form_token := coalesce(payload->>'token','');
    if form_token !~ '^[0-9a-f]{64}$' then
      return jsonb_build_object('status',400,'code','invalid_token','field','token');
    end if;
    token_fp := extensions.digest(form_token,'sha256');

    if payload ? 'reference' and jsonb_typeof(payload->'reference') <> 'null' then
      if jsonb_typeof(payload->'reference') <> 'object' then
        return jsonb_build_object('status',400,'code','invalid_input','field','reference');
      end if;
      foreach field_name in array array['id','title','url'] loop
        if (payload->'reference') ? field_name and jsonb_typeof(payload->'reference'->field_name) <> 'string' then
          return jsonb_build_object('status',400,'code','invalid_input','field','reference');
        end if;
      end loop;
      v_reference := jsonb_build_object('id',coalesce(payload->'reference'->>'id',''),
        'title',coalesce(payload->'reference'->>'title',''),'url',coalesce(payload->'reference'->>'url',''));
      if length(v_reference->>'id') > 64 or (v_reference->>'id' <> '' and v_reference->>'id' !~ '^[a-zA-Z0-9_-]+$')
        or length(v_reference->>'title') > 160 or length(v_reference->>'url') > 2048
        or (v_reference->>'title') ~ '[[:cntrl:]]' or (v_reference->>'url') ~ '[[:cntrl:]]'
        or position(E'\\' in (v_reference->>'url')) > 0
        or ((v_reference->>'url') <> '' and not (
          ((v_reference->>'url') like '/%' and (v_reference->>'url') not like '//%')
          or (v_reference->>'url') = 'https://game-digger22-portfolio.vercel.app'
          or (v_reference->>'url') like 'https://game-digger22-portfolio.vercel.app/%'
        )) then return jsonb_build_object('status',400,'code','invalid_input','field','reference'); end if;
    end if;

    v_selection := coalesce(payload->'selections','[]'::jsonb);
    begin
      v_quote := gd_private.inquiry_quote(v_selection);
    exception when invalid_parameter_value then
      return jsonb_build_object('status',400,'code','invalid_input','field','selections');
    end;
    -- Selection order and browser-calculated amounts are not authoritative.
    select coalesce(jsonb_agg(value order by value),'[]'::jsonb) into v_selection from jsonb_array_elements_text(v_selection);
    v_clean := jsonb_build_object('name',v_name,'email',v_email,'company',v_company,'service',v_service,
      'message',v_message,'schedule',v_schedule,'budget',v_budget,'reference',v_reference,
      'selections',v_selection,'consentVersion','2026-12-22');
    body_fp := extensions.digest(v_clean::text,'sha256');
    perform pg_advisory_xact_lock(20261222, 7281);

    select * into v_receipt from gd_private.inquiry_receipts where request_id = request_uuid and expires_at > t_now;
    if found then
      if v_receipt.token_fingerprint <> token_fp then
        return jsonb_build_object('status',409,'code','idempotency_conflict');
      end if;
      if v_receipt.removed then return jsonb_build_object('status',410,'code','already_removed'); end if;
      if v_receipt.body_fingerprint <> body_fp then return jsonb_build_object('status',409,'code','idempotency_conflict'); end if;
      return jsonb_build_object('status',200,'data',v_receipt.receipt || jsonb_build_object('saved',true,'duplicate',true));
    end if;
    select * into v_challenge from gd_private.inquiry_challenges where fingerprint = token_fp for update;
    if not found or v_challenge.expires_at <= t_now or v_challenge.consumed_at is not null then
      return jsonb_build_object('status',400,'code','invalid_token','field','token');
    end if;
    if v_challenge.created_at > t_now - interval '2 seconds' then
      return jsonb_build_object('status',429,'code','too_fast','retryAfter',2);
    end if;

    email_key := encode(extensions.digest(v_email,'sha256'),'hex');
    for rate in select * from (values
      ('submit-hour',date_trunc('hour',t_now),20,date_trunc('hour',t_now)+interval '1 hour'),
      ('submit-day',date_trunc('day',t_now),80,date_trunc('day',t_now)+interval '1 day'),
      ('email-hour:'||email_key,date_trunc('hour',t_now),3,date_trunc('hour',t_now)+interval '1 hour'),
      ('email-day:'||email_key,date_trunc('day',t_now),8,date_trunc('day',t_now)+interval '1 day')
    ) as r(bucket,starts_at,maximum,expires_at) loop
      select w.hits into hits from gd_private.inquiry_rate_windows w where w.bucket = rate.bucket and w.starts_at = rate.starts_at;
      if coalesce(hits,0) >= rate.maximum then
        return jsonb_build_object('status',429,'code','rate_limited','retryAfter',3600);
      end if;
    end loop;

    inquiry_uuid := extensions.gen_random_uuid();
    insert into gd_private.inquiries(id,request_id,created_at,updated_at,expires_at,contact_name,email,company,service,
      message,requested_schedule,budget_text,reference_project,selected_items,quote,consent_given,consent_version,consent_at)
    values(inquiry_uuid,request_uuid,t_now,t_now,t_now+interval '90 days',v_name,v_email,v_company,v_service,
      v_message,v_schedule,v_budget,v_reference,v_selection,v_quote,true,'2026-12-22',t_now);
    v_clean := jsonb_build_object('receiptId',inquiry_uuid,'receivedAt',t_now,'quote',v_quote);
    insert into gd_private.inquiry_receipts(request_id,inquiry_id,token_fingerprint,body_fingerprint,receipt,expires_at)
    values(request_uuid,inquiry_uuid,token_fp,body_fp,v_clean,t_now+interval '90 days');
    update gd_private.inquiry_challenges set consumed_at = t_now where fingerprint = token_fp;
    for rate in select * from (values
      ('submit-hour',date_trunc('hour',t_now),date_trunc('hour',t_now)+interval '1 hour'),
      ('submit-day',date_trunc('day',t_now),date_trunc('day',t_now)+interval '1 day'),
      ('email-hour:'||email_key,date_trunc('hour',t_now),date_trunc('hour',t_now)+interval '1 hour'),
      ('email-day:'||email_key,date_trunc('day',t_now),date_trunc('day',t_now)+interval '1 day')
    ) as r(bucket,starts_at,expires_at) loop
      insert into gd_private.inquiry_rate_windows(bucket,starts_at,hits,expires_at)
      values(rate.bucket,rate.starts_at,1,rate.expires_at)
      on conflict (bucket,starts_at) do update set hits = gd_private.inquiry_rate_windows.hits + 1;
    end loop;
    return jsonb_build_object('status',201,'data',v_clean || jsonb_build_object('saved',true,'duplicate',false));
  end if;

  if operation = 'list' then
    v_status := coalesce(payload->>'status','');
    if v_status not in ('','new','reviewing','contacted','closed') then return jsonb_build_object('status',400,'code','invalid_input'); end if;
    if payload ? 'limit' then
      if coalesce(payload->>'limit','') !~ '^[0-9]{1,2}$' then return jsonb_build_object('status',400,'code','invalid_input'); end if;
      v_limit := (payload->>'limit')::integer;
      if v_limit not between 1 and 50 then return jsonb_build_object('status',400,'code','invalid_input'); end if;
    end if;
    if payload ? 'cursor' then
      if jsonb_typeof(payload->'cursor') <> 'object' then return jsonb_build_object('status',400,'code','invalid_input'); end if;
      cursor_at := (payload->'cursor'->>'createdAt')::timestamptz;
      cursor_id := (payload->'cursor'->>'id')::uuid;
      if cursor_at is null or cursor_id is null then return jsonb_build_object('status',400,'code','invalid_input'); end if;
    end if;
    select coalesce(jsonb_agg(jsonb_build_object('id',q.id,'receivedAt',q.created_at,'expiresAt',q.expires_at,
      'name',q.contact_name,'email',q.email,'company',q.company,'service',q.service,'status',q.status,
      'messagePreview',left(q.message,120),'quoteTotal',q.quote->'total','packageName',q.quote->>'packageName')
      order by q.created_at desc,q.id desc),'[]'::jsonb)
    into v_rows from (
      select * from gd_private.inquiries i where i.expires_at > t_now and (v_status = '' or i.status = v_status)
        and (cursor_at is null or (i.created_at,i.id) < (cursor_at,cursor_id))
      order by i.created_at desc,i.id desc limit v_limit+1
    ) q;
    if jsonb_array_length(v_rows) > v_limit then
      v_rows := v_rows - v_limit;
      v_last := v_rows->(v_limit-1);
      v_next := jsonb_build_object('createdAt',v_last->>'receivedAt','id',v_last->>'id');
    end if;
    select jsonb_build_object('new',count(*) filter(where status='new'),'reviewing',count(*) filter(where status='reviewing'),
      'contacted',count(*) filter(where status='contacted'),'closed',count(*) filter(where status='closed'),'total',count(*))
    into v_counts from gd_private.inquiries where expires_at > t_now;
    return jsonb_build_object('status',200,'data',jsonb_build_object('rows',v_rows,'nextCursor',v_next,'counts',v_counts));
  end if;

  if coalesce(payload->>'id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return jsonb_build_object('status',400,'code','invalid_input');
  end if;
  inquiry_uuid := (payload->>'id')::uuid;
  if operation = 'delete' then
    perform pg_advisory_xact_lock(20261222, 7281);
    delete from gd_private.inquiries where id = inquiry_uuid;
    update gd_private.inquiry_receipts set removed = true,body_fingerprint = null,
      receipt = jsonb_build_object('receiptId',inquiry_uuid) where inquiry_id = inquiry_uuid;
    return jsonb_build_object('status',204);
  end if;
  if operation = 'update' then
    v_status := coalesce(payload->>'status','');
    if v_status not in ('new','reviewing','contacted','closed') then return jsonb_build_object('status',400,'code','invalid_input'); end if;
    update gd_private.inquiries set status = v_status,updated_at = t_now where id = inquiry_uuid and expires_at > t_now;
    if not found then return jsonb_build_object('status',404,'code','not_found'); end if;
    return jsonb_build_object('status',200,'data',jsonb_build_object('id',inquiry_uuid,'status',v_status,'updatedAt',t_now));
  end if;
  select * into v_row from gd_private.inquiries where id = inquiry_uuid and expires_at > t_now;
  if not found then return jsonb_build_object('status',404,'code','not_found'); end if;
  return jsonb_build_object('status',200,'data',jsonb_build_object('id',v_row.id,'receivedAt',v_row.created_at,
    'updatedAt',v_row.updated_at,'expiresAt',v_row.expires_at,'status',v_row.status,'name',v_row.contact_name,
    'email',v_row.email,'company',v_row.company,'service',v_row.service,'message',v_row.message,
    'schedule',v_row.requested_schedule,'budget',v_row.budget_text,'reference',v_row.reference_project,
    'selections',v_row.selected_items,'quote',v_row.quote,'consentVersion',v_row.consent_version,'consentAt',v_row.consent_at));
exception
  when invalid_text_representation or invalid_datetime_format or datetime_field_overflow or numeric_value_out_of_range then
    return jsonb_build_object('status',400,'code','invalid_input');
  when others then
    -- Keep diagnostics and request data out of the public response and logs.
    return jsonb_build_object('status',503,'code','unavailable');
end;
$$;
revoke all on function gd_private.handle_inquiry_request(jsonb) from public, anon, authenticated;
grant execute on function gd_private.handle_inquiry_request(jsonb) to anon;

create or replace function public.portfolio_inquiries_request(payload jsonb)
returns jsonb language sql security invoker set search_path = '' as $$
  select gd_private.handle_inquiry_request(payload);
$$;
revoke all on function public.portfolio_inquiries_request(jsonb) from public, anon, authenticated;
grant usage on schema gd_private to anon;
grant execute on function public.portfolio_inquiries_request(jsonb) to anon;

commit;
