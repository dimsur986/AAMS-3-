-- Run once on a NEW Supabase project. No Google credentials required.
begin;
create table if not exists public.aams_records (
  kind text not null check (kind in ('Assets','Maintenance','Mutations','Loans','Migrations','AuditLogs','Users','Settings','Roles','RolePermissions','RoleDelegations','StockOpnames','StockOpnameDetails','Documents','Notifications','ApprovalLogs','AssetReports','ReportAttachments','ReportActivities')),
  key text not null check(length(key) between 1 and 300), body jsonb not null check(jsonb_typeof(body)='object'),
  seq bigint generated always as identity,
  primary key(kind,key),
  check (key = case when kind='Settings' then body->>'key' else body->>'id' end)
);
create unique index if not exists aams_asset_code_unique on public.aams_records(lower(trim(body->>'assetCode'))) where kind='Assets';
create unique index if not exists aams_username_unique on public.aams_records(lower(trim(body->>'username'))) where kind='Users';
create unique index if not exists aams_auth_unique on public.aams_records((body->>'authId')) where kind='Users' and coalesce(body->>'authId','')<>'';
create unique index if not exists aams_one_super_admin on public.aams_records((body->>'role')) where kind='Users' and body->>'role'='SUPER_ADMIN';
create index if not exists aams_report_asset on public.aams_records((body->>'assetId')) where kind='AssetReports';
create index if not exists aams_record_seq on public.aams_records(kind,seq);
create table if not exists public.aams_revision(id int primary key check(id=1), version bigint not null);
insert into public.aams_revision values(1,0) on conflict do nothing;
create table if not exists public.aams_rate(key text primary key, window_start timestamptz not null, count int not null);
create table if not exists public.aams_upload_batches(
 id uuid primary key, owner_key text not null, purpose text not null check(purpose in ('incident','document')),
 asset_id text not null, files jsonb not null, expires_at timestamptz not null default now()+interval '30 minutes',
 consumed boolean not null default false
);
alter table public.aams_records enable row level security;
alter table public.aams_revision enable row level security;
alter table public.aams_rate enable row level security;
alter table public.aams_upload_batches enable row level security;
revoke all on public.aams_records,public.aams_revision,public.aams_rate,public.aams_upload_batches from public,anon,authenticated;
grant select,insert,update,delete on public.aams_records,public.aams_revision,public.aams_rate,public.aams_upload_batches to service_role;
grant usage,select on sequence public.aams_records_seq_seq to service_role;
create index if not exists aams_asset_key_ci on public.aams_records(lower(key)) where kind='Assets';
create index if not exists aams_maintenance_code on public.aams_records((body->>'assetCode')) where kind='Maintenance';
-- Atomic read: a single MVCC statement, optional list of kinds.
create or replace function public.aams_snapshot(p_kinds text[] default null)
returns jsonb language sql stable set search_path=public as $$
 select jsonb_build_object('revision',r.version,'rows',coalesce((
   select jsonb_object_agg(kind,items) from (
     select kind,jsonb_agg(body order by seq) items from aams_records
       where p_kinds is null or kind=any(p_kinds) group by kind
   ) s),'{}'::jsonb)) from aams_revision r where id=1;
$$;
-- QR endpoint reads one asset and related records rather than the entire inventory.
create or replace function public.aams_asset_snapshot(p_asset_key text)
returns jsonb language sql stable set search_path=public as $$
 with a as (
   select key,body from aams_records where kind='Assets'
     and (lower(key)=lower(trim(p_asset_key)) or lower(trim(body->>'assetCode'))=lower(trim(p_asset_key)))
     order by case when lower(key)=lower(trim(p_asset_key)) then 0 else 1 end limit 1
 ), selected as (
   select r.kind,r.body,r.seq from aams_records r
   where r.kind='Settings'
   or (r.kind='Assets' and r.key=(select key from a))
   or (r.kind='AssetReports' and r.body->>'assetId'=(select key from a))
   or (r.kind='Maintenance' and r.body->>'assetCode'=(select body->>'assetCode' from a))
 )
 select jsonb_build_object('revision',v.version,'rows',coalesce((
  select jsonb_object_agg(kind,items) from (select kind,jsonb_agg(body order by seq) items from selected group by kind) z
 ),'{}'::jsonb)) from aams_revision v where id=1;
$$;
-- Changes apply together or not at all. Global revision protects concurrent verification/loan/approval.
create or replace function public.aams_commit(p_revision bigint,p_changes jsonb,p_batch uuid default null)
returns boolean language plpgsql set search_path=public as $$
declare v bigint; c jsonb;
begin
 select version into v from aams_revision where id=1 for update;
 if v<>p_revision then return false; end if;
 if p_batch is not null then
   update aams_upload_batches set consumed=true where id=p_batch and not consumed and expires_at>now();
   if not found then raise exception 'Upload batch expired or already used'; end if;
 end if;
 for c in select * from jsonb_array_elements(p_changes) loop
   if c->'body'='null'::jsonb then
     delete from aams_records where kind=c->>'kind' and key=c->>'key';
   else
     insert into aams_records(kind,key,body) values(c->>'kind',c->>'key',c->'body')
     on conflict(kind,key) do update set body=excluded.body;
   end if;
 end loop;
 update aams_revision set version=version+1 where id=1;
 return true;
end $$;
create or replace function public.aams_limit(p_key text,p_max int,p_seconds int)
returns boolean language plpgsql set search_path=public as $$
declare n int;
begin
 insert into aams_rate(key,window_start,count) values(p_key,now(),1)
 on conflict(key) do update set
 count=case when aams_rate.window_start<now()-make_interval(secs=>p_seconds) then 1 else aams_rate.count+1 end,
 window_start=case when aams_rate.window_start<now()-make_interval(secs=>p_seconds) then now() else aams_rate.window_start end
 returning count into n;
 return n<=p_max;
end $$;
revoke all on function public.aams_snapshot(text[]),public.aams_asset_snapshot(text),public.aams_commit(bigint,jsonb,uuid),public.aams_limit(text,int,int) from public,anon,authenticated;
grant execute on function public.aams_snapshot(text[]),public.aams_asset_snapshot(text),public.aams_commit(bigint,jsonb,uuid),public.aams_limit(text,int,int) to service_role;
-- Private bucket: no browser object policies. Signed single-use upload + signed short-lived read.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('aams-private','aams-private',false,20971520,array['image/jpeg','image/png','image/webp','video/mp4','video/webm','application/pdf'])
on conflict(id) do nothing;
insert into public.aams_records(kind,key,body) values
 ('Settings','hospitalName','{"key":"hospitalName","value":"Rumah Sakit Universitas Airlangga"}'),
 ('Settings','departmentName','{"key":"departmentName","value":"Instalasi Anestesi & Terapi Intensif"}'),
 ('Settings','calibrationAlertDays','{"key":"calibrationAlertDays","value":"30"}'),
 ('Settings','defaultLocations','{"key":"defaultLocations","value":"OK 1, OK 2, OK 3, OK 4, OK 5, OK 6, ICU, Ruang Pulih Sadar (PACU), Poli Anestesi, Gudang Alkes Anestesi"}')
 on conflict do nothing;
insert into public.aams_records(kind,key,body)
select 'Roles',r,jsonb_build_object('id',r,'name',r) from unnest(array['SUPER_ADMIN','PJR','NIC','PERAWAT']) r on conflict do nothing;
commit;
