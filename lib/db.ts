import { neon } from "@neondatabase/serverless";

// Neon Postgres holds the whole file tree (names, folders, sizes, stars, trash); B2 only holds file bytes.
let client: ReturnType<typeof neon> | undefined;
export const sql = ((...a: Parameters<ReturnType<typeof neon>>) => {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set");
  return (client ??= neon(process.env.DATABASE_URL))(...a);
}) as ReturnType<typeof neon>;

let ready: Promise<unknown> | undefined;
export const init = () =>
  (ready ??= (async () => {
    await sql`create table if not exists nodes (
      id uuid primary key default gen_random_uuid(),
      owner_id text not null,
      parent_id uuid references nodes(id) on delete cascade,
      name text not null,
      is_folder boolean not null,
      size bigint not null default 0,
      storage_key text,
      starred boolean not null default false,
      trashed_at timestamptz,
      modified_at timestamptz not null default now()
    )`;
    await sql`alter table nodes add column if not exists owner_id text not null default ''`;
    // One live item per name inside a folder, per user (root has parent_id null).
    await sql`drop index if exists nodes_live_name`;
    await sql`create unique index if not exists nodes_live_name_owner on nodes
      (owner_id, coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), name) where trashed_at is null`;
    await sql`create table if not exists profile (id int primary key default 1, name text not null default 'Admin', photo_key text)`;
  })().catch((e) => { ready = undefined; throw e; }));
