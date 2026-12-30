begin;

create table public.facilities (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null, name text not null, name_si text not null,
  timezone text not null default 'Asia/Colombo'
);
create table public.services (
  id uuid primary key default gen_random_uuid(),
  facility_id uuid not null references public.facilities,
  slug text not null, name text not null, name_si text not null,
  prefix text not null check (prefix ~ '^[A-Z]{1,4}$'),
  counter text not null, grace_seconds int not null default 120 check (grace_seconds between 15 and 900),
  availability text not null default 'open' check (availability in ('open','paused','draining','closed')),
  issuing boolean not null default true,
  version bigint not null default 0,
  unique(facility_id,slug)
);
create table public.profiles (
  user_id uuid primary key references auth.users on delete cascade,
  display_name text not null
);
create table public.facility_admins (
  user_id uuid primary key references public.profiles on delete cascade,
  facility_id uuid not null references public.facilities,
  enabled boolean not null default true
);
create table public.staff_assignments (
  user_id uuid not null references public.profiles on delete cascade,
  service_id uuid not null references public.services,
  enabled boolean not null default true,
  primary key(user_id,service_id)
);
create table public.service_days (
  service_id uuid not null references public.services,
  day date not null, last_number bigint not null default 0,
  primary key(service_id,day)
);
create table public.tokens (
  id uuid primary key default gen_random_uuid(),
  service_id uuid not null references public.services,
  day date not null, number bigint not null, label text not null,
  customer_id uuid references auth.users on delete set null,
  source text not null check (source in ('digital','walk-in')),
  status text not null default 'waiting'
    check (status in ('waiting','called','in_service','completed','missed','cancelled')),
  order_key bigint not null,
  issued_at timestamptz not null, first_call_at timestamptz, called_at timestamptz,
  grace_until timestamptz, started_at timestamptz, completed_at timestamptz,
  rejoined_at timestamptz, rejoin_count int not null default 0 check (rejoin_count in (0,1)),
  nic_hash text, mobile_hash text, mobile_masked text,
  priority boolean not null default false,
  unique(service_id,day,number), unique(service_id,day,label)
);
create unique index tokens_one_active on public.tokens(service_id) where status in ('called','in_service');
create unique index tokens_one_per_customer on public.tokens(service_id,customer_id)
  where customer_id is not null and status in ('waiting','called','in_service');
create unique index tokens_one_per_nic on public.tokens(service_id,nic_hash)
  where nic_hash is not null and status in ('waiting','called','in_service');
create unique index tokens_one_per_mobile on public.tokens(service_id,mobile_hash)
  where mobile_hash is not null and status in ('waiting','called','in_service');
create index tokens_waiting_order on public.tokens(service_id,order_key) where status='waiting';
create index tokens_recent_completed on public.tokens(service_id,completed_at desc) where status='completed';
create index tokens_customer_history on public.tokens(customer_id,issued_at desc);
create index tokens_day_history on public.tokens(service_id,day,issued_at desc);
create table public.token_call_history (
  token_id uuid not null references public.tokens,
  attempt int not null check (attempt in (1,2)),
  called_at timestamptz not null, outcome text check (outcome in ('started','missed')),
  primary key(token_id,attempt)
);
create table public.queue_events (
  id bigint generated always as identity primary key, occurred_at timestamptz not null default clock_timestamp(),
  service_id uuid not null references public.services, token_id uuid references public.tokens,
  actor uuid, action text not null, previous_status text, resulting_status text,
  version bigint not null, details jsonb not null default '{}'
);
create index queue_events_service_time on public.queue_events(service_id,occurred_at desc);
create index queue_events_token on public.queue_events(token_id);
create table public.queue_requests (
  actor uuid not null, service_id uuid not null references public.services,
  request_id uuid not null, payload jsonb not null, result jsonb not null,
  created_at timestamptz not null default clock_timestamp(),
  primary key(actor,service_id,request_id)
);
create index queue_requests_actor_time on public.queue_requests(actor,created_at desc);
create table public.public_queue_status (
  service_id uuid primary key references public.services,
  version bigint not null, availability text not null, accepting boolean not null, waiting int not null,
  active_label text, active_status text, updated_at timestamptz not null
);
revoke all on public.facilities,public.services,public.profiles,public.facility_admins,
  public.staff_assignments,public.service_days,public.tokens,public.token_call_history,
  public.queue_events,public.queue_requests,public.public_queue_status from public,anon,authenticated;
alter table public.facilities enable row level security;
alter table public.services enable row level security;
alter table public.profiles enable row level security;
alter table public.facility_admins enable row level security;
alter table public.staff_assignments enable row level security;
alter table public.service_days enable row level security;
alter table public.tokens enable row level security;
alter table public.token_call_history enable row level security;
alter table public.queue_events enable row level security;
alter table public.queue_requests enable row level security;
alter table public.public_queue_status enable row level security;
grant select on public.public_queue_status to anon,authenticated;
create policy public_queue_projection on public.public_queue_status for select to anon,authenticated using (true);

create function public.q_member(service uuid, admin_only boolean default false) returns boolean
language sql stable set search_path = '' as $$
  select auth.uid() is not null and not coalesce(auth.jwt()->>'is_anonymous'='true',false) and (
    exists (select 1 from public.facility_admins a join public.services s on s.facility_id=a.facility_id
      where s.id=service and a.user_id=auth.uid() and a.enabled)
    or (not admin_only and exists (select 1 from public.staff_assignments a
      where a.service_id=service and a.user_id=auth.uid() and a.enabled))
  )
$$;

create function public.q_publish(service uuid) returns void
language sql set search_path = '' as $$
  insert into public.public_queue_status
  select s.id,s.version,s.availability,s.issuing and s.availability='open',
    (select count(*) from public.tokens t where t.service_id=s.id and t.status='waiting'),
    a.label,a.status,clock_timestamp()
  from public.services s left join public.tokens a on a.service_id=s.id and a.status in ('called','in_service')
  where s.id=service
  on conflict (service_id) do update set version=excluded.version,availability=excluded.availability,
    accepting=excluded.accepting,waiting=excluded.waiting,active_label=excluded.active_label,
    active_status=excluded.active_status,updated_at=excluded.updated_at
$$;

create function public.q_object(t public.tokens) returns jsonb
language sql stable set search_path = '' as $$
  select to_jsonb(t)-'customer_id'-'order_key'-'nic_hash'-'mobile_hash'
$$;

create function public.q_average(service uuid) returns numeric
language sql stable set search_path = '' as $$
  select case when count(*) >= 3 then avg(d.duration) end from (
    select extract(epoch from (t.completed_at-t.started_at)) as duration
    from public.tokens t where t.service_id=service and t.status='completed' and t.completed_at>t.started_at
    order by t.completed_at desc,t.id desc limit 10
  ) d
$$;

create function public.q_estimate(service uuid, ahead int, anchor timestamptz) returns jsonb
language sql stable set search_path = '' as $$
  select case
    when s.availability in ('paused','closed') then jsonb_build_object('reason',s.availability)
    when a.status='called' then '{"reason":"check_in"}'::jsonb
    when obs.mean is null then '{"reason":"history"}'::jsonb
    else jsonb_build_object('reason','available','seconds',round(calc.seconds),
      'target',anchor + make_interval(secs => calc.seconds::double precision)) end
  from public.services s
  left join public.tokens a on a.service_id=s.id and a.status in ('called','in_service')
  cross join lateral (select public.q_average(service) as mean) obs
  cross join lateral (select greatest(0,obs.mean-coalesce(extract(epoch from (anchor-a.started_at)),obs.mean))
    + ahead*obs.mean as seconds) calc
  where s.id=service
$$;

create function public.queue_catalog() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(p) || jsonb_build_object(
    'id',s.id,'name',s.name,'name_si',s.name_si,'slug',s.slug,'counter',s.counter,
    'facility',f.name,'facility_si',f.name_si,'facility_slug',f.slug,'timezone',f.timezone,
    'estimate',public.q_estimate(s.id,p.waiting,statement_timestamp())
  ) order by case f.slug when 'hospital' then 0 when 'bank' then 1 when 'government' then 2 else 3 end,
    f.slug,s.slug),'[]'::jsonb)
  from public.services s join public.facilities f on f.id=s.facility_id
  join public.public_queue_status p on p.service_id=s.id
$$;

create function public.queue_access() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('name',(select p.display_name from public.profiles p where p.user_id=auth.uid() and
    not coalesce(auth.jwt()->>'is_anonymous'='true',false)), 'services',
    coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'admin',public.q_member(s.id,true)))
      from public.services s where public.q_member(s.id)), '[]'::jsonb))
$$;

create function public.queue_customer() returns jsonb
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

create function public.queue_operate(p_service uuid, p_action text, p_request uuid, p_token uuid default null,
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

create function public.queue_staff(p_service uuid) returns jsonb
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

create function public.queue_history(p_service uuid,p_day date,p_status text,p_search text,p_offset int)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.q_member(p_service) then raise exception 'Access denied'; end if;
  if p_offset is null or p_offset<0 or p_offset>100000 or length(p_search)>80 then raise exception 'Invalid filter'; end if;
  return (select coalesce(jsonb_agg(public.q_object(t) || jsonb_build_object('calls',(
    select coalesce(jsonb_agg(to_jsonb(c)-'token_id' order by attempt),'[]') from public.token_call_history c where c.token_id=t.id
  )) order by t.issued_at desc,t.id desc),'[]') from (
    select * from public.tokens where service_id=p_service and (p_day is null or day=p_day)
      and (p_status is null or status=p_status) and (p_search is null or strpos(lower(label),lower(p_search))>0)
    order by issued_at desc,id desc offset p_offset limit 31
  ) t);
end
$$;

create function public.queue_report(p_service uuid,p_day date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare zone text;
begin
  if not public.q_member(p_service) then raise exception 'Access denied'; end if;
  select f.timezone into zone from public.services s join public.facilities f on f.id=s.facility_id where s.id=p_service;
  return (
    with issued as (select * from public.tokens where service_id=p_service and day=p_day),
    activity as (
      select * from public.queue_events where service_id=p_service
      and occurred_at>=p_day::timestamp at time zone zone
      and occurred_at<(p_day+1)::timestamp at time zone zone
    ),
    hours as (
      select h.hour, count(i.id)::int as total,
        count(i.id) filter(where source='digital')::int as digital,
        count(i.id) filter(where source='walk-in')::int as walkin
      from generate_series(0,23) h(hour) left join issued i on extract(hour from timezone(zone,i.issued_at))=h.hour
      group by h.hour
    ),
    days as (
      select d::date as day,count(t.id)::int total from generate_series(p_day-6,p_day,interval '1 day') d
      left join public.tokens t on t.service_id=p_service and t.day=d::date group by d
    )
    select jsonb_build_object(
      'issued',count(*),'digital',count(*) filter(where source='digital'),'walkin',count(*) filter(where source='walk-in'),
      'completed',(select count(*) from activity where action='complete'),
      'cancelled',(select count(*) from activity where action in ('cancel_customer','cancel_walkin')),
      'waiting',count(*) filter(where status='waiting'),
      'missed',(select count(*) from activity where action='miss'),
      'unique_missed',(select count(distinct token_id) from activity where action='miss'),
      'repeat_calls',(select count(*) from activity a join public.tokens t on t.id=a.token_id
        where a.action='call_next' and t.first_call_at<a.occurred_at),
      'average_wait',avg(extract(epoch from (first_call_at-issued_at))),
      'hours',(select jsonb_agg(to_jsonb(hours) order by hour) from hours),
      'days',(select jsonb_agg(to_jsonb(days) order by day) from days)
    ) from issued
  );
end
$$;

create function public.queue_admin(p_service uuid,p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.q_member(p_service,true) then raise exception 'Access denied'; end if;
  if p_offset is null or p_offset<0 or p_offset>100000 then raise exception 'Invalid offset'; end if;
  return jsonb_build_object(
    'staff',(select coalesce(jsonb_agg(to_jsonb(x) order by x.display_name,x.service_id),'[]') from (
      select a.user_id,a.service_id,a.enabled,p.display_name,s.name as service_name
      from public.staff_assignments a join public.services s on s.id=a.service_id
      join public.profiles p on p.user_id=a.user_id
      where s.facility_id=(select facility_id from public.services where id=p_service)
    ) x),
    'events',(select coalesce(jsonb_agg(e.item order by e.id desc),'[]') from (
      select a.id,to_jsonb(a)-'actor'-'details' || jsonb_build_object('label',t.label,'actor_name',p.display_name) as item
      from public.queue_events a left join public.tokens t on t.id=a.token_id left join public.profiles p on p.user_id=a.actor
      where a.service_id=p_service order by a.id desc offset p_offset limit 31
    ) e)
  );
end
$$;

revoke execute on function public.q_member(uuid,boolean),public.q_publish(uuid),public.q_object(public.tokens),
  public.q_average(uuid),public.q_estimate(uuid,int,timestamptz),
  public.queue_catalog(),public.queue_access(),public.queue_customer(),public.queue_operate(uuid,text,uuid,uuid,jsonb),
  public.queue_staff(uuid),public.queue_history(uuid,date,text,text,int),public.queue_report(uuid,date),public.queue_admin(uuid,int)
  from public,anon,authenticated;
grant execute on function public.queue_catalog() to anon,authenticated;
grant execute on function public.queue_access(),public.queue_customer(),public.queue_operate(uuid,text,uuid,uuid,jsonb),
  public.queue_staff(uuid),public.queue_history(uuid,date,text,text,int),public.queue_report(uuid,date),public.queue_admin(uuid,int)
  to authenticated;

alter publication supabase_realtime add table public.public_queue_status;
commit;
