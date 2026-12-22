-- Run after the migration using the project's SQL management connection.
-- All records use dummy data and the entire transaction is rolled back.
-- Never replace the dummy email with a real person's information.
begin;

do $$
declare
  prepared jsonb;
  request jsonb;
  response jsonb;
  receipt_id uuid;
  token text;
  admin_session text;
  request_id uuid := extensions.gen_random_uuid();
  matching_count integer;
begin
  assert not (select prosecdef from pg_proc where oid='public.portfolio_inquiries_request(jsonb)'::regprocedure), 'Public wrapper must be invoker';
  assert has_function_privilege('anon','public.portfolio_inquiries_request(jsonb)','execute'), 'Public RPC unavailable';
  assert not has_table_privilege('anon','gd_private.inquiries','select'), 'Anonymous table read must be denied';
  assert not has_table_privilege('anon','gd_private.inquiries','insert'), 'Anonymous table insert must be denied';

  response := public.portfolio_inquiries_request('{"op":"list"}');
  assert response->>'status'='401', 'Inquiry list must require a valid session';
  response := public.portfolio_inquiries_request('{"op":"list","session":"bad"}');
  assert response->>'status'='401', 'Invalid session must be denied';

  prepared := public.portfolio_inquiries_request('{"op":"prepare"}');
  assert prepared->>'status'='200', 'Prepare must succeed';
  token := prepared->'data'->>'token';
  assert token ~ '^[0-9a-f]{64}$', 'Prepare must issue a valid token';
  request := jsonb_build_object('op','submit','requestId',request_id,'token',token,
    'name','문의 기능 검증용 가상 담당자','email','portfolio-smoke@example.invalid',
    'company','기능 검증용 가상 기업','service','전시 지도와 릴스 3편',
    'message','자동화 테스트에서 만든 가상의 문의입니다. 실제 연락 대상이 없습니다.',
    'schedule','일정 미정','budget','협의','consent',true,'consentVersion','2026-12-22',
    'website','','selections',jsonb_build_array('map','three'),'quote',jsonb_build_object('total',1));
  response := public.portfolio_inquiries_request(request || '{"consent":false}'::jsonb);
  assert response->>'status'='400' and response->>'code'='consent_required', 'Consent is required';
  response := public.portfolio_inquiries_request(request || '{"selections":["custom","brand"]}'::jsonb);
  assert response->>'status'='400', 'Conflicting choices must be rejected';
  response := public.portfolio_inquiries_request(request || '{"selections":["unknown"]}'::jsonb);
  assert response->>'status'='400', 'Unknown choices must be rejected';
  response := public.portfolio_inquiries_request(request || '{"reference":{"id":42}}'::jsonb);
  assert response->>'status'='400', 'Malformed reference must be rejected';
  update gd_private.inquiry_challenges set created_at=clock_timestamp()+interval '1 second'
  where fingerprint=extensions.digest(token,'sha256');
  response := public.portfolio_inquiries_request(request);
  assert response->>'status'='429' and response->>'code'='too_fast', 'New tokens must respect the minimum age';

  update gd_private.inquiry_challenges set created_at=clock_timestamp()-interval '3 seconds'
  where fingerprint=extensions.digest(token,'sha256');
  response := public.portfolio_inquiries_request(request);
  assert response->>'status'='201' and response->'data'->>'saved'='true', 'Valid inquiry must persist';
  receipt_id := (response->'data'->>'receiptId')::uuid;
  assert response->'data'->'quote'->>'total'='3850000', 'Price must be recalculated on the server';
  assert response->'data'->'quote'->>'packageKey'='expo', 'Package must match the selected items';
  assert not (response->'data' ? 'email') and not (response->'data' ? 'message'), 'Receipt must not echo contact data';
  response := public.portfolio_inquiries_request(request);
  assert response->>'status'='200' and response->'data'->>'duplicate'='true', 'Identical retry must succeed idempotently';
  assert (response->'data'->>'receiptId')::uuid=receipt_id, 'Retry receipt must be stable';
  select count(*) into matching_count from gd_private.inquiries where id=receipt_id;
  assert matching_count=1, 'Retry must not duplicate the inquiry';
  response := public.portfolio_inquiries_request(request || '{"message":"내용을 바꾸어 재전송하는 가상 테스트입니다."}'::jsonb);
  assert response->>'status'='409', 'Changed retry must conflict';
  response := public.portfolio_inquiries_request(request || jsonb_build_object('requestId',extensions.gen_random_uuid()));
  assert response->>'status'='400' and response->>'code'='invalid_token', 'Consumed token must not create another inquiry';

  admin_session := encode(extensions.gen_random_bytes(32),'hex');
  insert into gd_private.sessions(fingerprint,expires)
  values(extensions.digest(admin_session,'sha256'),clock_timestamp()+interval '5 minutes');
  response := public.portfolio_inquiries_request(jsonb_build_object('op','get','id',receipt_id,'session',admin_session));
  assert response->>'status'='200' and response->'data'->>'email'='portfolio-smoke@example.invalid', 'Administrator must be able to read the saved inquiry';
  response := public.portfolio_inquiries_request(jsonb_build_object('op','list','limit',null,'session',admin_session));
  assert response->>'status'='400', 'Null list limit must not produce an unbounded response';
  response := public.portfolio_inquiries_request(jsonb_build_object('op','update','id',receipt_id,'status','reviewing','session',admin_session));
  assert response->>'status'='200' and response->'data'->>'status'='reviewing', 'Administrator must be able to update status';
  response := public.portfolio_inquiries_request(jsonb_build_object('op','get','id',receipt_id,'session',admin_session));
  assert response->'data'->>'status'='reviewing', 'Status update must persist';
  response := public.portfolio_inquiries_request(jsonb_build_object('op','delete','id',receipt_id,'session',admin_session));
  assert response->>'status'='204', 'Administrator must be able to delete inquiries';
  assert not exists(select 1 from gd_private.inquiries where id=receipt_id), 'Deletion must remove the inquiry';
  assert exists(select 1 from gd_private.inquiry_receipts where inquiry_id=receipt_id and removed and body_fingerprint is null), 'Deletion must erase the body fingerprint';
  response := public.portfolio_inquiries_request(request);
  assert response->>'status'='410', 'Deleted inquiry must not reappear through retry';
end;
$$;

rollback;
