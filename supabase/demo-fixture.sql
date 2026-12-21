begin;
insert into auth.users values ('90000000-0000-4000-8000-000000000001'),('90000000-0000-4000-8000-000000000002');
insert into public.profiles values ('90000000-0000-4000-8000-000000000001','Alex Morgan'),
 ('90000000-0000-4000-8000-000000000002','Sam Perera');
insert into public.facility_admins(user_id,facility_id)
  values ('90000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001');
insert into public.staff_assignments(user_id,service_id)
  select '90000000-0000-4000-8000-000000000001',id from public.services;
insert into public.staff_assignments(user_id,service_id)
  values ('90000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000001');

do $$
declare
  svc uuid := '20000000-0000-4000-8000-000000000001';
  stamp timestamptz := clock_timestamp();
  business_day date := timezone('Asia/Colombo',stamp)::date;
  tok uuid;
  issued timestamptz;
  first_call timestamptz;
  ended timestamptz;
begin
  insert into public.service_days values(svc,business_day,57);
  for n in 1..57 loop
    issued := stamp-make_interval(secs=>case when n<=48 then (49-n)*262+360 else (58-n)*49 end);
    first_call := issued+make_interval(secs=>34+(n*11)%125);
    ended := first_call+make_interval(secs=>125+(n*19)%130);
    insert into public.tokens(service_id,day,number,label,source,status,order_key,issued_at,first_call_at,
      called_at,started_at,completed_at,grace_until)
    values (svc,business_day,n,'A-'||lpad(n::text,3,'0'),case when n%5 in (0,2) then 'walk-in' else 'digital' end,
      case when n in (17,35) then 'missed' when n=29 then 'cancelled' when n<=48 then 'completed'
        when n=49 then 'called' else 'waiting' end,n,issued,
      case when n<=49 and n<>29 then case when n=49 then stamp-interval '18 seconds' else first_call end end,
      case when n<=49 and n<>29 then case when n=49 then stamp-interval '18 seconds' else first_call end end,
      case when n<=48 and n not in (17,29,35) then first_call+interval '4 seconds' end,
      case when n<=48 and n not in (17,29,35) then ended end,
      case when n=49 then stamp+interval '102 seconds' end)
    returning id into tok;
    if n<=49 and n<>29 then
      insert into public.token_call_history values (tok,1,case when n=49 then stamp-interval '18 seconds' else first_call end,
        case when n in (17,35) then 'missed' when n<49 then 'started' end);
    end if;
    if n<=48 then
      insert into public.queue_events(occurred_at,service_id,token_id,action,previous_status,resulting_status,version)
      values (case when n in (17,29,35) then first_call else ended end,svc,tok,
        case when n in (17,35) then 'miss' when n=29 then 'cancel_walkin' else 'complete' end,
        case when n in (17,35) then 'called' when n=29 then 'waiting' else 'in_service' end,
        case when n in (17,35) then 'missed' when n=29 then 'cancelled' else 'completed' end,0);
    end if;
  end loop;
  perform public.q_publish(svc);
end $$;
commit;
