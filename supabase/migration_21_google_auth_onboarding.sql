-- ---------------------------------------------------------------------------
-- 21. Google-only auth profiles + mandatory business onboarding
--
-- - public.users mirrors the minimum Google profile needed by the app and
--   tracks onboarding_completed.
-- - businesses gains the canonical user_id / settlement account columns while
--   preserving owner_id / bank_account_number for the existing dashboard,
--   voice, and Bachs payout code paths.
-- ---------------------------------------------------------------------------

-- 1. App-level user profiles -------------------------------------------------

create table if not exists public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  google_id text,
  email text,
  name text,
  avatar_url text,
  onboarding_completed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists users_google_id_unique_idx
  on public.users (google_id)
  where google_id is not null;

alter table public.users enable row level security;

revoke all on public.users from anon;
grant select, update on public.users to authenticated;
grant all on public.users to service_role;

drop policy if exists "users read own profile" on public.users;
create policy "users read own profile"
  on public.users
  for select
  to authenticated
  using (id = auth.uid());

drop policy if exists "users update own profile" on public.users;
create policy "users update own profile"
  on public.users
  for update
  to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- 2. Business onboarding columns + backfills ---------------------------------

alter table public.businesses
  add column if not exists user_id uuid references auth.users(id) on delete cascade,
  add column if not exists account_number text,
  add column if not exists account_name text,
  add column if not exists phone text,
  add column if not exists category text,
  add column if not exists address text;

-- Keep both ownership columns populated for existing and future rows.
update public.businesses
set user_id = owner_id
where user_id is null and owner_id is not null;

update public.businesses
set owner_id = user_id
where owner_id is null and user_id is not null;

update public.businesses
set account_number = bank_account_number
where account_number is null and bank_account_number is not null;

update public.businesses
set bank_account_number = account_number
where bank_account_number is null and account_number is not null;

create or replace function public.sync_business_user_id()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.user_id is null and new.owner_id is not null then
    new.user_id := new.owner_id;
  elsif new.owner_id is null and new.user_id is not null then
    new.owner_id := new.user_id;
  elsif new.user_id is distinct from new.owner_id then
    if tg_op = 'UPDATE' and new.user_id is distinct from old.user_id then
      new.owner_id := new.user_id;
    else
      new.user_id := new.owner_id;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists businesses_sync_user_id on public.businesses;
create trigger businesses_sync_user_id
  before insert or update on public.businesses
  for each row
  execute function public.sync_business_user_id();

-- Replace owner-only RLS with policies covering both the new user_id column
-- and the legacy owner_id column. Service-role/admin access bypasses RLS.
drop policy if exists "owner reads own business" on public.businesses;
create policy "owner reads own business"
  on public.businesses
  for select
  to authenticated
  using (auth.uid() is not null and (owner_id = auth.uid() or user_id = auth.uid()));

drop policy if exists "owner inserts own business" on public.businesses;
create policy "owner inserts own business"
  on public.businesses
  for insert
  to authenticated
  with check (auth.uid() is not null and (owner_id = auth.uid() or user_id = auth.uid()));

drop policy if exists "owner updates own business" on public.businesses;
create policy "owner updates own business"
  on public.businesses
  for update
  to authenticated
  using (auth.uid() is not null and (owner_id = auth.uid() or user_id = auth.uid()))
  with check (auth.uid() is not null and (owner_id = auth.uid() or user_id = auth.uid()));

-- 3. Create the public profile automatically for every new auth user -------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  provider text := coalesce(new.raw_app_meta_data->>'provider', '');
  v_google_id text;
  v_name text;
  v_avatar text;
begin
  if provider = 'google' then
    v_google_id := nullif(
      coalesce(
        new.raw_user_meta_data->>'sub',
        new.raw_user_meta_data->>'provider_id'
      ),
      ''
    );
  end if;

  v_name := nullif(
    coalesce(
      new.raw_user_meta_data->>'full_name',
      new.raw_user_meta_data->>'name'
    ),
    ''
  );
  v_avatar := nullif(
    coalesce(
      new.raw_user_meta_data->>'avatar_url',
      new.raw_user_meta_data->>'picture'
    ),
    ''
  );

  insert into public.users (id, google_id, email, name, avatar_url)
  values (new.id, v_google_id, new.email, v_name, v_avatar)
  on conflict (id) do update
    set google_id = coalesce(excluded.google_id, public.users.google_id),
        email = coalesce(excluded.email, public.users.email),
        name = coalesce(excluded.name, public.users.name),
        avatar_url = coalesce(excluded.avatar_url, public.users.avatar_url),
        updated_at = now();

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();

-- 4. Backfill all existing auth users and business owners --------------------

insert into public.users (id, google_id, email, name, avatar_url, onboarding_completed)
select
  u.id,
  case
    when coalesce(u.raw_app_meta_data->>'provider', '') = 'google'
      then nullif(coalesce(u.raw_user_meta_data->>'sub', u.raw_user_meta_data->>'provider_id'), '')
    else null
  end,
  u.email,
  nullif(coalesce(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name'), ''),
  nullif(coalesce(u.raw_user_meta_data->>'avatar_url', u.raw_user_meta_data->>'picture'), ''),
  exists (
    select 1
    from public.businesses b
    where b.owner_id = u.id or b.user_id = u.id
  )
from auth.users u
on conflict (id) do update
  set google_id = coalesce(public.users.google_id, excluded.google_id),
      email = coalesce(excluded.email, public.users.email),
      name = coalesce(excluded.name, public.users.name),
      avatar_url = coalesce(excluded.avatar_url, public.users.avatar_url),
      onboarding_completed = public.users.onboarding_completed or excluded.onboarding_completed,
      updated_at = now();

update public.users u
set google_id = i.provider_id,
    updated_at = now()
from auth.identities i
where i.user_id = u.id
  and i.provider = 'google'
  and i.provider_id is not null
  and u.google_id is null;

-- Existing owners already finished their business profile.
update public.users u
set onboarding_completed = true,
    updated_at = now()
where exists (
  select 1
  from public.businesses b
  where b.owner_id = u.id or b.user_id = u.id
)
  and u.onboarding_completed = false;
