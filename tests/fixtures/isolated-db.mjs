import {readdir,readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

export const gardener='10000000-0000-0000-0000-000000000001';
export const caretaker='10000000-0000-0000-0000-000000000002';
export const stranger='10000000-0000-0000-0000-000000000003';

export async function fixtureDatabase(beforeMigration){
 const db=new PGlite();
 await db.waitReady;
 // Platform stubs only. The application's tables and permissions come from the migrations.
 await db.exec(`create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
 create schema auth; create table auth.users(id uuid primary key);
 create table auth.sessions(id uuid primary key,user_id uuid not null,created_at timestamptz not null);
 create function auth.jwt() returns jsonb language sql stable as $$select jsonb_build_object('session_id',nullif(current_setting('request.jwt.claim.session_id',true),''))$$;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 grant usage on schema public,auth to anon,authenticated;
 grant execute on function auth.uid() to anon,authenticated;
 create schema storage;
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,created_at timestamptz not null default now(),unique(bucket_id,name));
 alter table storage.objects enable row level security;
 grant usage on schema storage to anon,authenticated;
 grant select,insert,delete on storage.objects to anon,authenticated;
 create publication supabase_realtime;
 insert into auth.users values('${gardener}'),('${caretaker}'),('${stranger}');`);
 const directory=new URL('../../supabase/migrations/',import.meta.url);
 for(const filename of (await readdir(directory)).filter(f=>f.endsWith('.sql')).sort()){
  await beforeMigration?.(filename,db);
  await db.exec((await readFile(new URL(filename,directory),'utf8')).replace(/^\uFEFF/,''));
 }
 await db.exec(`insert into public.profiles values('${gardener}','GARDENER'),('${caretaker}','CARETAKER');`);
 return db;
}

export async function fixtureRole(db,user,role='authenticated',session){
 await db.exec('reset role');
 await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claim.session_id',$2,false)",[user??'',session??'']);
 await db.exec('set role '+role);
}
