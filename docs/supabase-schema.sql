-- 遮词 · Supabase 后端初始化
--
-- 在 Supabase 控制台的 SQL Editor 里整段执行一次即可。重复执行是安全的
-- （建表用 if not exists，策略先 drop 再建）。
--
-- 执行完之后还要做两件事，否则手机号注册不会直接返回登录态：
--   1. Authentication → Providers → Phone：关掉 "Enable phone confirmations"
--   2. Authentication → Providers → Email：可以整个关掉（本站不用邮箱登录）
--
-- 权限模型：所有表都开行级权限，只允许 owner_id = auth.uid() 的行被读写。
-- anon key 是公开的，真正的边界在这里。

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- 首页词库快照

create table if not exists public.cizhe_snapshots (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  rev bigint not null default 1,
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  constraint cizhe_snapshots_owner_key unique (owner_id)
);

-- ------------------------------------------------------------ 阅读器文档元数据

create table if not exists public.cizhe_reader_docs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  doc_id text not null,
  title text not null default '',
  format text not null default '',
  created_at_ms bigint not null default 0,
  updated_at_ms bigint not null default 0,
  last_opened_at_ms bigint not null default 0,
  progress double precision not null default 0,
  word_count integer not null default 0,
  deleted boolean not null default false,
  content_version bigint not null default 0,
  file_name text,
  file_mime text,
  file_size bigint not null default 0,
  updated_at timestamptz not null default now(),
  constraint cizhe_reader_docs_owner_doc_key unique (owner_id, doc_id)
);

create index if not exists cizhe_reader_docs_sync_idx
  on public.cizhe_reader_docs (owner_id, updated_at_ms);

-- ------------------------------------------ 阅读器记录（译文/批注/问答/概览/设置）

create table if not exists public.cizhe_reader_records (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null,
  record_id text not null,
  doc_id text not null default '',
  payload jsonb not null default '{}'::jsonb,
  updated_at_ms bigint not null default 0,
  deleted boolean not null default false,
  updated_at timestamptz not null default now(),
  constraint cizhe_reader_records_owner_kind_key unique (owner_id, kind, record_id)
);

create index if not exists cizhe_reader_records_sync_idx
  on public.cizhe_reader_records (owner_id, updated_at_ms);

-- ------------------------------------------------------------------ 行级权限

alter table public.cizhe_snapshots enable row level security;
alter table public.cizhe_reader_docs enable row level security;
alter table public.cizhe_reader_records enable row level security;

drop policy if exists cizhe_snapshots_owner on public.cizhe_snapshots;
create policy cizhe_snapshots_owner on public.cizhe_snapshots
  for all to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

drop policy if exists cizhe_reader_docs_owner on public.cizhe_reader_docs;
create policy cizhe_reader_docs_owner on public.cizhe_reader_docs
  for all to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

drop policy if exists cizhe_reader_records_owner on public.cizhe_reader_records;
create policy cizhe_reader_records_owner on public.cizhe_reader_records
  for all to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

revoke all on public.cizhe_snapshots from anon;
revoke all on public.cizhe_reader_docs from anon;
revoke all on public.cizhe_reader_records from anon;

grant select, insert, update, delete on public.cizhe_snapshots to authenticated;
grant select, insert, update, delete on public.cizhe_reader_docs to authenticated;
grant select, insert, update, delete on public.cizhe_reader_records to authenticated;

-- ---------------------------------------------------------------- 对象存储

-- 正文包和原始 PDF 走这里，路径固定为 <user_id>/cizhe-reader/...
insert into storage.buckets (id, name, public, file_size_limit)
values ('cizhe', 'cizhe', false, 52428800)
on conflict (id) do nothing;

drop policy if exists cizhe_objects_read on storage.objects;
create policy cizhe_objects_read on storage.objects
  for select to authenticated
  using (bucket_id = 'cizhe' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists cizhe_objects_insert on storage.objects;
create policy cizhe_objects_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'cizhe' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists cizhe_objects_update on storage.objects;
create policy cizhe_objects_update on storage.objects
  for update to authenticated
  using (bucket_id = 'cizhe' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'cizhe' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists cizhe_objects_delete on storage.objects;
create policy cizhe_objects_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'cizhe' and (storage.foldername(name))[1] = auth.uid()::text);
