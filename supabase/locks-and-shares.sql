-- Memory House v2: friend locks and share links. Run once in the Supabase SQL editor (after schema.sql).
-- Nobody, guests included, can read these tables directly; everything goes through the functions below.

-- ---------------------------------------------------------------- friend locks
-- A locked memory is encrypted in the owner's browser. Its key waits here, and is only handed back
-- to the owner (who holds the secret) once enough friends have said yes through the link.
create table if not exists public.locks (
  id text primary key check (char_length(id) between 8 and 32),
  secret text not null check (char_length(secret) between 20 and 80),
  key text not null check (char_length(key) <= 200),
  title text not null check (char_length(title) <= 80),
  owner_name text not null check (char_length(owner_name) <= 40),
  question text not null default '' check (char_length(question) <= 160),
  needed int not null check (needed between 1 and 10),
  opened_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.lock_votes (
  lock_id text not null references public.locks on delete cascade,
  voter text not null check (char_length(voter) between 8 and 64),
  name text not null check (char_length(name) between 1 and 40),
  yes boolean not null,
  note text not null default '' check (char_length(note) <= 140),
  at timestamptz not null default now(),
  primary key (lock_id, voter)
);

alter table public.locks enable row level security;
alter table public.lock_votes enable row level security;
revoke all on public.locks, public.lock_votes from anon, authenticated;

-- what a friend (or the owner) sees: never the key or the secret
create or replace function public.lock_info(p_id text) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'title', l.title, 'owner', l.owner_name, 'question', l.question, 'needed', l.needed,
    'opened', l.opened_at is not null,
    'votes', coalesce((select json_agg(json_build_object('name', v.name, 'yes', v.yes, 'note', v.note, 'at', v.at) order by v.at)
                       from lock_votes v where v.lock_id = l.id), '[]'::json))
  from locks l where l.id = p_id
$$;

create or replace function public.create_lock(p_id text, p_secret text, p_key text, p_title text, p_owner text, p_question text, p_needed int)
returns void language sql security definer set search_path = public as $$
  insert into locks (id, secret, key, title, owner_name, question, needed)
  values (p_id, p_secret, p_key, p_title, p_owner, coalesce(p_question, ''), p_needed)
$$;

-- one vote per browser; voting again changes it
create or replace function public.vote_lock(p_id text, p_voter text, p_name text, p_yes boolean, p_note text)
returns json language plpgsql security definer set search_path = public as $$
begin
  insert into lock_votes (lock_id, voter, name, yes, note)
  values (p_id, p_voter, p_name, p_yes, coalesce(p_note, ''))
  on conflict (lock_id, voter) do update set name = excluded.name, yes = excluded.yes, note = excluded.note, at = now();
  return public.lock_info(p_id);
end $$;

-- the key, only for the owner and only once enough friends agree
create or replace function public.open_lock(p_id text, p_secret text)
returns text language plpgsql security definer set search_path = public as $$
declare l public.locks;
begin
  select * into l from public.locks where id = p_id and secret = p_secret;
  if not found then return null; end if;
  if (select count(*) from public.lock_votes where lock_id = p_id and yes) < l.needed then return null; end if;
  update public.locks set opened_at = coalesce(opened_at, now()) where id = p_id;
  return l.key;
end $$;

-- ---------------------------------------------------------------- share links
-- A read-only copy of a house that anyone with the link can walk through. Only whoever made it
-- (holding its secret) can update it.
create table if not exists public.shares (
  id text primary key check (char_length(id) between 8 and 32),
  secret text not null check (char_length(secret) between 20 and 80),
  data jsonb not null check (pg_column_size(data) < 2000000),
  updated_at timestamptz not null default now()
);
alter table public.shares enable row level security;
revoke all on public.shares from anon, authenticated;

create or replace function public.save_share(p_id text, p_secret text, p_data jsonb)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  insert into public.shares (id, secret, data) values (p_id, p_secret, p_data)
  on conflict (id) do update set data = excluded.data, updated_at = now() where public.shares.secret = p_secret;
  return found;
end $$;

create or replace function public.get_share(p_id text)
returns jsonb language sql stable security definer set search_path = public as $$
  select data from public.shares where id = p_id
$$;

revoke all on function public.lock_info(text), public.create_lock(text, text, text, text, text, text, int),
  public.vote_lock(text, text, text, boolean, text), public.open_lock(text, text),
  public.save_share(text, text, jsonb), public.get_share(text) from public;
grant execute on function public.lock_info(text), public.create_lock(text, text, text, text, text, text, int),
  public.vote_lock(text, text, text, boolean, text), public.open_lock(text, text),
  public.save_share(text, text, jsonb), public.get_share(text) to anon, authenticated;

-- photos, videos and voice notes of shared houses: public to read, anyone may add (25 MB each, media only)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('shared', 'shared', true, 26214400, array['image/*', 'video/*', 'audio/*', 'application/octet-stream'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "add shared files" on storage.objects;
create policy "add shared files" on storage.objects for insert to anon, authenticated with check (bucket_id = 'shared');
