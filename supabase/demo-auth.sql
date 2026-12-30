create schema if not exists auth;
create table if not exists auth.users(id uuid primary key, email text, is_anonymous boolean not null default false);
create role anon;
create role authenticated;
create publication supabase_realtime;
create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb,'{}'::jsonb)
$$;
create function auth.uid() returns uuid language sql stable as $$
  select (auth.jwt()->>'sub')::uuid
$$;
grant usage on schema auth to anon,authenticated;
