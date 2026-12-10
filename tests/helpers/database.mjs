import { PGlite } from '@electric-sql/pglite'
import { readdir, readFile } from 'node:fs/promises'

// Disposable real PostgreSQL engine. It never connects to a Supabase project.
export async function database({legacyFixture}={}) {
  const db = new PGlite()
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth; CREATE SCHEMA storage;
    CREATE TABLE auth.users(id uuid primary key, email text, raw_user_meta_data jsonb default '{}', created_at timestamptz default now());
    CREATE TABLE auth.sessions(id uuid primary key, user_id uuid references auth.users(id) on delete cascade);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb $$;
    CREATE TABLE storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    CREATE TABLE storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text references storage.buckets(id),name text);
    ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
    GRANT USAGE ON SCHEMA public,auth,storage TO anon,authenticated,service_role;
    GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO authenticated,service_role;
  `)
  const directory = new URL('../../supabase/migrations/', import.meta.url)
  for (const file of (await readdir(directory)).filter(name => name.endsWith('.sql')).sort()) {
    try {
      if(file.startsWith('010_')&&legacyFixture)await legacyFixture(db)
      await db.exec(await readFile(new URL(file,directory),'utf8'))
    }
    catch (error) { await db.close(); throw new Error(`Migration ${file}: ${error.message}`, { cause:error }) }
  }
  await db.exec('GRANT ALL ON ALL TABLES IN SCHEMA public,auth,storage TO service_role; GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role; GRANT SELECT ON public.shops,public.shop_staff,public.profiles TO authenticated;')
  return db
}

export async function asRole(db, role, userId, task) {
  if (!['authenticated','anon','service_role'].includes(role)) throw new Error('Invalid fixture role')
  await db.exec(`SET ROLE ${role}`)
  await db.query("SELECT set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)",[userId ?? '',JSON.stringify({sub:userId,role})])
  try { return await task() }
  finally { await db.exec('RESET ROLE'); await db.exec("SELECT set_config('request.jwt.claim.sub','',false),set_config('request.jwt.claims','{}',false)") }
}

export async function fixtureUser(db, username) {
  const { rows } = await db.query("INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES(gen_random_uuid(),$1,jsonb_build_object('username',$2::text,'full_name',$2::text)) RETURNING id",[`${username}@example.test`,username])
  return rows[0].id
}

export async function fixtureShop(db, owner, name='Fixture café') {
  const {rows} = await db.query("INSERT INTO public.shops(name,qr_code) VALUES($1,gen_random_uuid()::text) RETURNING id",[name])
  const shop=rows[0].id
  await db.query("INSERT INTO public.shop_staff(shop_id,user_id,role) VALUES($1,$2,'owner')",[shop,owner])
  const {rows:branches}=await db.query('SELECT id FROM public.branches WHERE shop_id=$1',[shop])
  return {shop,branch:branches[0].id}
}
