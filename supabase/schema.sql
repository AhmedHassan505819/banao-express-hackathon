-- Memory House: one house per signed-in person, plus their photos, videos and voice notes.
-- Run once in the Supabase SQL editor.

create table if not exists public.houses (
  user_id uuid primary key references auth.users on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.houses enable row level security;

-- only signed-in people reach the table through the API (row rules below narrow it to their own row)
revoke all on public.houses from anon;
grant select, insert, update on public.houses to authenticated;

drop policy if exists "read own house" on public.houses;
drop policy if exists "add own house" on public.houses;
drop policy if exists "change own house" on public.houses;
create policy "read own house" on public.houses for select using (auth.uid() = user_id);
create policy "add own house" on public.houses for insert with check (auth.uid() = user_id);
create policy "change own house" on public.houses for update using (auth.uid() = user_id);

-- private bucket; each person's files live under a folder named after their user id
insert into storage.buckets (id, name, public) values ('memories', 'memories', false) on conflict (id) do nothing;

drop policy if exists "read own files" on storage.objects;
drop policy if exists "add own files" on storage.objects;
drop policy if exists "change own files" on storage.objects;
drop policy if exists "remove own files" on storage.objects;
create policy "read own files" on storage.objects for select using (bucket_id = 'memories' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "add own files" on storage.objects for insert with check (bucket_id = 'memories' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "change own files" on storage.objects for update using (bucket_id = 'memories' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "remove own files" on storage.objects for delete using (bucket_id = 'memories' and (storage.foldername(name))[1] = auth.uid()::text);
