begin;

alter table public.tokens add column if not exists priority boolean not null default false;

create or replace function public.queue_customer() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x.item order by x.priority,x.issued_at desc),'[]'::jsonb) from (
    select case when t.status in ('waiting','called','in_service','missed') then 0 else 1 end priority,
      t.issued_at, public.q_object(t) || jsonb_build_object(
      'ahead',case when t.status='waiting' then n.ahead end,
      'server_time',statement_timestamp(),
      'estimate',case when t.status='waiting' then public.q_estimate(t.service_id,n.ahead,p.updated_at) end,
      'status_at',(select max(occurred_at) from public.queue_events where token_id=t.id),
      'queue',to_jsonb(p)) item
    from public.tokens t join public.public_queue_status p on p.service_id=t.service_id
    cross join lateral (select count(*)::int as ahead from public.tokens w
      where w.service_id=t.service_id and w.status='waiting'
        and ((w.priority and not t.priority)
          or (w.priority=t.priority and (w.order_key,w.id)<(t.order_key,t.id)))) n
    where t.customer_id=auth.uid()
    order by priority,t.issued_at desc limit 100
  ) x
$$;

create or replace function public.queue_operate(p_service uuid, p_action text, p_request uuid, p_token uuid default null,
  p_data jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor_id uuid := auth.uid();
  stamp timestamptz;
  svc public.services%rowtype;
  tok public.tokens%rowtype;
  prior public.queue_requests%rowtype;
  payload jsonb;
  nic_value text;
  mobile_value text;
  nic_digest text;
  mobile_digest text;
  mobile_display text;
  result jsonb;
  prev text;
  after_status text;
  business_day date;
  zone text;
  seq bigint;
  position_key bigint;
  active_exists boolean;
  target_user uuid;
  new_service uuid;
begin
  if actor_id is null then raise exception 'Sign in required'; end if;
  if p_request is null or p_service is null or p_action is null or p_data is null
    or jsonb_typeof(p_data)<>'object' or octet_length(p_data::text)>8192 then
    raise exception 'Invalid request';
  end if;
  if (p_token is not null) <> (p_action in ('start','complete','miss','rejoin','cancel_customer','cancel_walkin','set_priority'))
    or (p_action not in ('configure','assign_staff','add_staff','create_service','issue_digital','issue_walkin','set_priority') and p_data<>'{}'::jsonb) then
    raise exception 'Invalid request';
  end if;
  if p_action='issue_digital' then
    nic_value := upper(regexp_replace(coalesce(p_data->>'nic',''),'[\s-]','','g'));
    mobile_value := regexp_replace(coalesce(p_data->>'mobile',''),'[\s-]','','g');
    if nic_value !~ '^([0-9]{12}|[0-9]{9}[VX])$' then
      raise exception 'Enter a valid NIC number';
    end if;
    if nic_value ~ '^[0-9]{9}[VX]$' then
      -- Old NIC (9 digits + V/X) converts to the same person's 12-digit NIC,
      -- so one person cannot hold tokens under both formats.
      nic_value := '19' || substring(nic_value from 1 for 5) || '0' || substring(nic_value from 6 for 4);
    end if;
    if mobile_value ~ '^\+94(7[0-9]{8})$' then
      mobile_value := '+94' || substring(mobile_value from 4);
    elsif mobile_value ~ '^94(7[0-9]{8})$' then
      mobile_value := '+94' || substring(mobile_value from 3);
    elsif mobile_value ~ '^0(7[0-9]{8})$' then
      mobile_value := '+94' || substring(mobile_value from 2);
    else
      raise exception 'Enter a valid mobile number';
    end if;
    nic_digest := encode(sha256(convert_to('queueflow-nic:' || nic_value,'UTF8')),'hex');
    mobile_digest := encode(sha256(convert_to('queueflow-mobile:' || mobile_value,'UTF8')),'hex');
    mobile_display := '+94 7* *** **' || right(mobile_value,2);
    payload := jsonb_build_array(p_action,p_token,
      jsonb_build_object('nic_hash',nic_digest,'mobile_hash',mobile_digest));
  else
    payload := jsonb_build_array(p_action,p_token,p_data);
  end if;

  select * into svc from public.services where id=p_service for update;
  if not found then raise exception 'Service unavailable'; end if;
  stamp := clock_timestamp();
  select f.timezone into zone from public.facilities f where f.id=svc.facility_id;
  business_day := timezone(zone,stamp)::date;

  if p_action='issue_digital' then
    if not coalesce(auth.jwt()->>'is_anonymous'='true',false) then raise exception 'Customer session required'; end if;
    perform pg_advisory_xact_lock(hashtextextended(actor_id::text,0));
  elsif p_action='cancel_customer' then
    if not exists (select 1 from public.tokens where id=p_token and service_id=p_service and customer_id=actor_id) then
      raise exception 'Access denied';
    end if;
  elsif not public.q_member(p_service,p_action in ('configure','assign_staff','add_staff','create_service')) then
    raise exception 'Access denied';
  end if;

  select * into prior from public.queue_requests
  where actor=actor_id and service_id=p_service and request_id=p_request;
  if found then
    if prior.payload is distinct from payload then raise exception 'Request ID already used'; end if;
    return prior.result;
  end if;
  if p_action='issue_digital' and (select count(*) from public.queue_requests
    where actor=actor_id and created_at>stamp-interval '1 minute')>=8 then
    raise exception 'Too many requests. Try again shortly';
  end if;

  select exists(select 1 from public.tokens where service_id=p_service and status in ('called','in_service'))
  into active_exists;
  if p_token is not null then
    select * into tok from public.tokens where id=p_token and service_id=p_service;
    if not found then raise exception 'Token unavailable'; end if;
    prev := tok.status;
  end if;

  case p_action
    when 'issue_digital','issue_walkin' then
      if p_action='issue_digital' then
        select * into tok from public.tokens where service_id=p_service and customer_id=actor_id
          and status in ('waiting','called','in_service');
        if found then
          select count(*) into position_key from public.tokens w
          where w.service_id=p_service and w.status='waiting'
            and ((w.priority and not tok.priority)
              or (w.priority=tok.priority and (w.order_key,w.id)<(tok.order_key,tok.id)));
          result := jsonb_build_object('token',public.q_object(tok),'version',svc.version,
            'ahead',case when tok.status='waiting' then position_key end,
            'estimate',case when tok.status='waiting' then public.q_estimate(p_service,position_key::int,stamp) end);
          insert into public.queue_requests(actor,service_id,request_id,payload,result)
          values(actor_id,p_service,p_request,payload,result);
          return result;
        end if;
      end if;
      if p_action='issue_digital' and exists (
        select 1 from public.tokens where service_id=p_service
          and status in ('waiting','called','in_service')
          and (nic_hash=nic_digest or mobile_hash=mobile_digest)
      ) then
        raise exception 'A token already exists for this NIC or mobile number';
      end if;
      if p_action='issue_walkin' and p_data ? 'priority' and jsonb_typeof(p_data->'priority')<>'boolean'
        then raise exception 'Invalid request'; end if;
      if svc.availability<>'open' or not svc.issuing then raise exception 'Token issuance is stopped'; end if;
      insert into public.service_days(service_id,day,last_number) values(p_service,business_day,1)
      on conflict(service_id,day) do update set last_number=public.service_days.last_number+1
      returning last_number into seq;
      select coalesce(max(order_key),0)+1 into position_key from public.tokens
        where service_id=p_service and status='waiting';
      insert into public.tokens(service_id,day,number,label,customer_id,source,order_key,issued_at,
        nic_hash,mobile_hash,mobile_masked,priority)
      values(p_service,business_day,seq,svc.prefix||'-'||lpad(seq::text,greatest(3,length(seq::text)),'0'),
        case when p_action='issue_digital' then actor_id end,
        case when p_action='issue_digital' then 'digital' else 'walk-in' end,position_key,stamp,
        case when p_action='issue_digital' then nic_digest end,
        case when p_action='issue_digital' then mobile_digest end,
        case when p_action='issue_digital' then mobile_display end,
        p_action='issue_walkin' and coalesce((p_data->>'priority')::boolean,false))
      returning * into tok;
    when 'call_next' then
      if svc.availability not in ('open','draining') or active_exists then raise exception 'Counter cannot call next'; end if;
      select * into tok from public.tokens where service_id=p_service and status='waiting' order by priority desc,order_key,id limit 1;
      if not found then raise exception 'No tokens waiting'; end if;
      prev := 'waiting';
      update public.tokens set status='called',called_at=stamp,first_call_at=coalesce(first_call_at,stamp),
        grace_until=stamp+make_interval(secs=>svc.grace_seconds) where id=tok.id returning * into tok;
      insert into public.token_call_history(token_id,attempt,called_at) values(tok.id,tok.rejoin_count+1,stamp);
    when 'start' then
      if tok.status is distinct from 'called' then raise exception 'Token is not called'; end if;
      update public.tokens set status='in_service',started_at=stamp where id=tok.id returning * into tok;
      update public.token_call_history set outcome='started' where token_id=tok.id and attempt=tok.rejoin_count+1;
    when 'complete' then
      if tok.status is distinct from 'in_service' then raise exception 'Service has not started'; end if;
      update public.tokens set status='completed',completed_at=stamp where id=tok.id returning * into tok;
    when 'miss' then
      if tok.status is distinct from 'called' or stamp<tok.grace_until then raise exception 'Missed-turn grace period is still active'; end if;
      update public.tokens set status='missed' where id=tok.id returning * into tok;
      update public.token_call_history set outcome='missed' where token_id=tok.id and attempt=tok.rejoin_count+1;
    when 'rejoin' then
      if tok.status is distinct from 'missed' or tok.rejoin_count<>0 or svc.availability='closed'
        or (tok.customer_id is not null and exists(select 1 from public.tokens where service_id=p_service
          and customer_id=tok.customer_id and status in ('waiting','called','in_service'))) then
        raise exception 'Token is not eligible to rejoin';
      end if;
      with ordering as (
        select id,row_number() over(order by priority desc,order_key,id) n from public.tokens
        where service_id=p_service and status='waiting'
      )
      update public.tokens w set order_key=ordering.n*2 from ordering where w.id=ordering.id;
      select 1+least(2,count(*))*2 into position_key from public.tokens where service_id=p_service and status='waiting';
      update public.tokens set status='waiting',order_key=position_key,rejoin_count=1,rejoined_at=stamp
        where id=tok.id returning * into tok;
    when 'cancel_customer','cancel_walkin' then
      if tok.status is distinct from 'waiting' or
        (p_action='cancel_walkin' and tok.source<>'walk-in') then raise exception 'Token cannot be cancelled'; end if;
      update public.tokens set status='cancelled' where id=tok.id returning * into tok;
    when 'pause' then
      if svc.availability not in ('open','draining') then raise exception 'Counter cannot be paused'; end if;
      update public.services set availability='paused' where id=p_service;
    when 'resume' then
      if svc.availability not in ('paused','closed','draining') then raise exception 'Counter cannot be resumed'; end if;
      update public.services set availability=case when svc.availability='paused' and not issuing then 'draining' else 'open' end,
        issuing=case when svc.availability='paused' then issuing else true end where id=p_service;
    when 'drain' then
      if svc.availability<>'open' then raise exception 'Resume before stopping issuance'; end if;
      update public.services set availability='draining',issuing=false where id=p_service;
    when 'close' then
      if svc.availability='closed' or active_exists or exists(select 1 from public.tokens
        where service_id=p_service and status='waiting') then raise exception 'Resolve the waiting queue and active token before closing'; end if;
      update public.services set availability='closed',issuing=false where id=p_service;
    when 'configure' then
      if active_exists or exists(select 1 from public.tokens where service_id=p_service and status='waiting')
        then raise exception 'Resolve active and waiting tokens before changing service settings'; end if;
      if not exists(select 1 from pg_catalog.pg_timezone_names where name=p_data->>'timezone')
        or not coalesce(length(trim(p_data->>'facility')) between 1 and 80 and
          length(trim(p_data->>'facility_si')) between 1 and 80 and length(trim(p_data->>'name')) between 1 and 80
          and length(trim(p_data->>'name_si')) between 1 and 80 and length(trim(p_data->>'counter')) between 1 and 50,false)
        then raise exception 'Invalid service settings'; end if;
      if zone is distinct from p_data->>'timezone' and exists
        (select 1 from public.services where facility_id=svc.facility_id and id<>p_service) then
        raise exception 'Timezone changes require a single-service facility';
      end if;
      update public.facilities set name=trim(p_data->>'facility'),name_si=trim(p_data->>'facility_si'),
        timezone=p_data->>'timezone' where id=svc.facility_id;
      update public.services set name=trim(p_data->>'name'),name_si=trim(p_data->>'name_si'),
        counter=trim(p_data->>'counter'),prefix=p_data->>'prefix',grace_seconds=(p_data->>'grace_seconds')::int
        where id=p_service;
    when 'assign_staff' then
      if not exists(select 1 from public.staff_assignments sa join public.services s on s.id=sa.service_id
        where sa.user_id=(p_data->>'user_id')::uuid and s.facility_id=svc.facility_id)
        or not coalesce(length(trim(p_data->>'name')) between 1 and 80 and
          jsonb_typeof(p_data->'enabled')='boolean',false)
        or exists(select 1 from public.staff_assignments sa join public.services s on s.id=sa.service_id
          where sa.user_id=(p_data->>'user_id')::uuid and s.facility_id<>svc.facility_id)
        then raise exception 'Staff account is outside this facility or settings are invalid'; end if;
      update public.profiles set display_name=trim(p_data->>'name') where user_id=(p_data->>'user_id')::uuid;
      insert into public.staff_assignments(user_id,service_id,enabled)
      values((p_data->>'user_id')::uuid,p_service,(p_data->>'enabled')::boolean)
      on conflict(user_id,service_id) do update set enabled=excluded.enabled;
    when 'add_staff' then
      if not coalesce(length(trim(p_data->>'name')) between 1 and 80
          and (p_data->>'email') ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$',false)
        then raise exception 'Enter the staff email and display name'; end if;
      select id into target_user from auth.users
        where lower(email)=lower(trim(p_data->>'email')) and not coalesce(is_anonymous,false);
      if target_user is null then
        raise exception 'No account found for this email. Ask the staff member to sign up first.';
      end if;
      if exists(select 1 from public.staff_assignments sa join public.services s on s.id=sa.service_id
          where sa.user_id=target_user and s.facility_id<>svc.facility_id)
        or exists(select 1 from public.facility_admins fa
          where fa.user_id=target_user and fa.facility_id<>svc.facility_id)
        then raise exception 'This account already belongs to another facility'; end if;
      insert into public.profiles(user_id,display_name) values(target_user,trim(p_data->>'name'))
        on conflict(user_id) do update set display_name=excluded.display_name;
      insert into public.staff_assignments(user_id,service_id,enabled) values(target_user,p_service,true)
        on conflict(user_id,service_id) do update set enabled=true;
    when 'create_service' then
      if not coalesce(length(trim(p_data->>'name')) between 1 and 80
          and length(trim(p_data->>'name_si')) between 1 and 80
          and length(trim(p_data->>'counter')) between 1 and 50
          and (p_data->>'prefix') ~ '^[A-Z]{1,4}$',false)
        then raise exception 'Invalid service settings'; end if;
      insert into public.services(facility_id,slug,name,name_si,prefix,counter,availability,issuing)
      values(svc.facility_id,
        trim(both '-' from left(regexp_replace(lower(trim(p_data->>'name')),'[^a-z0-9]+','-','g'),40))
          || '-' || substr(md5(gen_random_uuid()::text),1,6),
        trim(p_data->>'name'),trim(p_data->>'name_si'),p_data->>'prefix',trim(p_data->>'counter'),
        'closed',false)
      returning id into new_service;
      perform public.q_publish(new_service);
    when 'set_priority' then
      if tok.status is distinct from 'waiting' or jsonb_typeof(p_data->'priority')<>'boolean'
        then raise exception 'Only a waiting token can change priority'; end if;
      update public.tokens set priority=(p_data->>'priority')::boolean where id=tok.id returning * into tok;
    else raise exception 'Unknown queue operation';
  end case;

  after_status := tok.status;
  if p_action in ('pause','resume','drain','close') then
    prev := svc.availability;
    select availability into after_status from public.services where id=p_service;
  end if;
  update public.services set version=version+1 where id=p_service returning version into svc.version;
  perform public.q_publish(p_service);
  insert into public.queue_events(occurred_at,service_id,token_id,actor,action,previous_status,resulting_status,version,details)
  values(stamp,p_service,tok.id,actor_id,p_action,prev,after_status,svc.version,
    case when p_action in ('configure','assign_staff','add_staff','create_service') then p_data else '{}'::jsonb end);
  result := jsonb_build_object('token',case when tok.id is not null then public.q_object(tok) end,'service_id',new_service,'version',svc.version,
    'ahead',case when tok.status='waiting' then (
      select count(*) from public.tokens w where w.service_id=p_service and w.status='waiting'
        and ((w.priority and not tok.priority) or (w.priority=tok.priority and (w.order_key,w.id)<(tok.order_key,tok.id)))) end,
    'estimate',case when tok.status='waiting' then public.q_estimate(p_service,(
      select count(*)::int from public.tokens w where w.service_id=p_service and w.status='waiting'
        and ((w.priority and not tok.priority) or (w.priority=tok.priority and (w.order_key,w.id)<(tok.order_key,tok.id)))),stamp) end);
  insert into public.queue_requests(actor,service_id,request_id,payload,result)
    values(actor_id,p_service,p_request,payload,result);
  return result;
end
$$;

create or replace function public.queue_staff(p_service uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare d date; zone text; anchor timestamptz := statement_timestamp();
begin
  if not public.q_member(p_service) then raise exception 'Access denied'; end if;
  select timezone(f.timezone,anchor)::date,f.timezone into d,zone from public.services s join public.facilities f on f.id=s.facility_id
    where s.id=p_service;
  return jsonb_build_object(
    'server_time',anchor,'day',d,'average',public.q_average(p_service),
    'completed',(select count(*) from public.queue_events where service_id=p_service and action='complete'
      and occurred_at>=d::timestamp at time zone zone and occurred_at<(d+1)::timestamp at time zone zone),
    'missed',(select count(*) from public.queue_events where service_id=p_service and action='miss'
      and occurred_at>=d::timestamp at time zone zone and occurred_at<(d+1)::timestamp at time zone zone),
    'active',(select public.q_object(t) from public.tokens t where t.service_id=p_service and status in ('called','in_service')),
    'waiting',(select coalesce(jsonb_agg(public.q_object(t) order by priority desc,order_key,id),'[]') from public.tokens t
      where t.service_id=p_service and status='waiting'),
    'recent',(select coalesce(jsonb_agg(public.q_object(t) order by t.issued_at desc),'[]') from (
      select * from public.tokens where service_id=p_service order by issued_at desc limit 50
    ) t),
    'settings',(select jsonb_build_object('prefix',prefix,'grace_seconds',grace_seconds,'issuing',issuing)
      from public.services where id=p_service)
  );
end
$$;

commit;
