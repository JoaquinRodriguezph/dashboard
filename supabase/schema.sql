-- ─────────────────────────────────────────────────────────────────────────────
-- The dashboard's cloud database. Paste ALL of this into the Supabase dashboard
-- → SQL Editor → New query, and press Run. Running it again is harmless: it
-- never deletes data.
-- ─────────────────────────────────────────────────────────────────────────────

-- 1. "The newest change wins" ------------------------------------------------
-- Runs before every save. If the saved row is newer than the incoming one, the
-- incoming one is ignored. It also stamps the server's time in synced_at, which
-- a device uses to ask "what changed since I last looked?".
create or replace function public.keep_newest() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- A device whose clock runs ahead must not win forever.
  if new.updated_at > now() + interval '2 minutes' then
    new.updated_at := now();
  end if;
  if tg_op = 'UPDATE' and new.updated_at < old.updated_at then
    return null; -- skip this save
  end if;
  new.synced_at := clock_timestamp();
  return new;
end $$;

-- 2. The tables --------------------------------------------------------------
-- All have the same columns:
--   user_id     whose row it is (filled in by itself)
--   id          the item's id in the app (a date for day_records, and so on)
--   data        the item itself, as JSON
--   updated_at  when it last changed on a device
--   deleted     true = deleted. The row stays, so other devices hear about it.
--   synced_at   when the server saved it
do $$
declare t text;
begin
  foreach t in array array[
    'dailies', 'completions', 'step_checks', 'day_records', 'day_notes',
    'todos', 'goals', 'ideas', 'affirmations', 'weekly_goals',
    'rewards', 'redemptions', 'settings', 'photos'
  ] loop
    execute format('
      create table if not exists public.%I (
        user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
        id         text not null,
        data       jsonb,
        updated_at timestamptz not null,
        deleted    boolean not null default false,
        synced_at  timestamptz not null default clock_timestamp(),
        primary key (user_id, id)
      )', t);
    execute format('create index if not exists %I on public.%I (user_id, synced_at)', t || '_sync', t);

    execute format('drop trigger if exists keep_newest on public.%I', t);
    execute format('create trigger keep_newest before insert or update on public.%I
                    for each row execute function public.keep_newest()', t);

    -- 3. Security: Row Level Security. Every request only ever sees, adds or
    --    changes rows whose user_id is the signed-in user. Visitors who aren't
    --    signed in ("anon") get nothing at all.
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "only my rows" on public.%I', t);
    execute format('create policy "only my rows" on public.%I for all to authenticated
                    using ((select auth.uid()) = user_id)
                    with check ((select auth.uid()) = user_id)', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update on public.%I to authenticated', t);
  end loop;
end $$;

-- 4. Photos: a PRIVATE bucket ------------------------------------------------
-- Files are stored as <your user id>/<photo id>.jpg, and you can only touch
-- files in your own folder.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 10485760, array['image/jpeg'])
on conflict (id) do update set public = false;

drop policy if exists "only my photos" on storage.objects;
create policy "only my photos" on storage.objects for all to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- 5. A check: 14 rows, each saying "true" -------------------------------------
select tablename, rowsecurity as protected
from pg_tables
where schemaname = 'public'
  and tablename in ('dailies', 'completions', 'step_checks', 'day_records', 'day_notes',
    'todos', 'goals', 'ideas', 'affirmations', 'weekly_goals',
    'rewards', 'redemptions', 'settings', 'photos')
order by tablename;
