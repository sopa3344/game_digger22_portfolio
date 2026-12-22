-- Run after portfolio-inquiries.sql, with pg_cron enabled on the existing project.
-- Hourly cleanup physically deletes expired inquiries, receipts, challenges and
-- counters. The RPC also excludes expired inquiries immediately at 90 days.
select gd_private.cleanup_inquiries();

do $$
declare existing_job bigint;
begin
  select jobid into existing_job from cron.job where jobname = 'portfolio-inquiries-cleanup';
  if existing_job is not null then perform cron.unschedule(existing_job); end if;
  perform cron.schedule('portfolio-inquiries-cleanup','17 * * * *','select gd_private.cleanup_inquiries();');
end;
$$;
