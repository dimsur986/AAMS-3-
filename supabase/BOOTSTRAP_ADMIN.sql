-- 1. Supabase Dashboard > Authentication > Users > Add user.
-- Enter a real email and strong password (min 8 characters); auto-confirm user.
-- 2. Replace the email below, then run this in SQL Editor.
-- If importing a legacy workbook, use the same username/email as the legacy SUPER_ADMIN.
do $$
declare email_input text := 'GANTI_EMAIL_ADMIN@contoh.com'; u uuid; uid text;
begin
 if email_input='GANTI_EMAIL_ADMIN@contoh.com' then raise exception 'Ubah email admin terlebih dahulu'; end if;
 select id into u from auth.users where lower(email)=lower(email_input);
 if u is null then raise exception 'Buat akun Supabase Auth terlebih dahulu'; end if;
 if exists(select 1 from public.aams_records where kind='Users' and body->>'role'='SUPER_ADMIN') then raise exception 'Super Administrator sudah ada'; end if;
 uid:='USR-'||gen_random_uuid()::text;
 insert into public.aams_records(kind,key,body) values('Users',uid,jsonb_build_object(
 'id',uid,'name','Super Administrator','username',lower(email_input),'authEmail',lower(email_input),
 'authId',u::text,'role','SUPER_ADMIN','unit','Instalasi Anestesi RSUA','active','Aktif','createdAt',now()));
 update public.aams_revision set version=version+1 where id=1;
end $$;
