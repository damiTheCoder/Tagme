-- ---------------------------------------------------------------------------
-- 20. 4-digit voice business IDs
--
-- Each active business gets a unique 4-digit code (1000-9999) that callers read
-- out after naming the business. The code is the primary lookup for Tagly's
-- Vapi assistant `match_business` tool.
-- ---------------------------------------------------------------------------

alter table businesses
  add column if not exists voice_code text;

-- Backfill existing businesses with distinct random 4-digit codes.
do $$
declare
  row_id uuid;
  candidate text;
  attempts integer;
begin
  perform pg_advisory_xact_lock(hashtext('businesses.voice_code'));

  for row_id in
    select id from businesses where voice_code is null order by created_at nulls first, id
  loop
    attempts := 0;
    loop
      candidate := (1000 + floor(random() * 9000))::int::text;
      exit when not exists (
        select 1 from businesses where voice_code = candidate
      );
      attempts := attempts + 1;
      if attempts >= 9000 then
        raise exception 'Unable to allocate a unique 4-digit voice_code';
      end if;
    end loop;

    update businesses set voice_code = candidate where id = row_id;
  end loop;
end $$;

create unique index if not exists businesses_voice_code_unique_idx
  on businesses (voice_code)
  where voice_code is not null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'businesses_voice_code_format'
      and conrelid = 'public.businesses'::regclass
  ) then
    alter table businesses
      add constraint businesses_voice_code_format
      check (voice_code is null or voice_code ~ '^[1-9][0-9]{3}$');
  end if;
end $$;

create or replace function assign_business_voice_code()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  candidate text;
  attempts integer := 0;
begin
  if new.voice_code is not null then
    return new;
  end if;

  -- Serialize code allocation so concurrent inserts cannot claim the same code.
  perform pg_advisory_xact_lock(hashtext('businesses.voice_code'));

  loop
    candidate := (1000 + floor(random() * 9000))::int::text;
    exit when not exists (
      select 1 from businesses
      where voice_code = candidate
        and id is distinct from new.id
    );

    attempts := attempts + 1;
    if attempts >= 9000 then
      raise exception 'Unable to allocate a unique 4-digit voice_code';
    end if;
  end loop;

  new.voice_code := candidate;
  return new;
end;
$$;

drop trigger if exists businesses_assign_voice_code on businesses;
create trigger businesses_assign_voice_code
  before insert or update on businesses
  for each row
  execute function assign_business_voice_code();
