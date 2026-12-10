import { randomUUID } from "node:crypto";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { BUCKET, removeKeys, s3 } from "@/lib/b2";
import { init, sql } from "@/lib/db";

export type Row = {
  id: string; parent_id: string | null; name: string; is_folder: boolean; size: string | number;
  storage_key: string | null; starred: boolean; trashed_at: string | null; modified_at: string;
};
export const TRASH = ".trash/";

const segs = (p: string) => p.split("/").filter(Boolean);
export const rows = async <T = Row>(q: Promise<unknown>) => (await q) as T[];

// Walk the live tree by names. Returns the folder id ("" for the root), or undefined if the path does not exist.
export async function folderId(o: string, path: string): Promise<string | null | undefined> {
  await init();
  let cur: string | null = null;
  for (const s of segs(path)) {
    const r: Row[] = await rows(sql`select id, is_folder from nodes where owner_id = ${o} and parent_id is not distinct from ${cur}::uuid and name = ${s} and trashed_at is null`);
    if (!r[0] || !r[0].is_folder) return undefined;
    cur = r[0].id;
  }
  return cur;
}

// Resolve a key ("a/b.png", "a/b/", or ".trash/a/b.png" for a trashed item) to its row.
export async function node(o: string, key: string): Promise<Row | undefined> {
  await init();
  const trashed = key.startsWith(TRASH);
  const parts = segs(trashed ? key.slice(TRASH.length) : key);
  if (!parts.length) return undefined;
  const last = parts.pop()!;
  const parent = await folderId(o, parts.join("/"));
  if (parent === undefined) return undefined;
  const r = await rows(trashed
    ? sql`select * from nodes where owner_id = ${o} and parent_id is not distinct from ${parent}::uuid and name = ${last} and trashed_at is not null order by trashed_at desc limit 1`
    : sql`select * from nodes where owner_id = ${o} and parent_id is not distinct from ${parent}::uuid and name = ${last} and trashed_at is null`);
  return r[0];
}

// A free name in a folder: "a.png" -> "a (1).png" when taken.
export async function freeName(o: string, parent: string | null, name: string) {
  const dot = name.lastIndexOf(".");
  const [stem, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
  for (let i = 0; ; i++) {
    const n = i ? `${stem} (${i})${ext}` : name;
    const r = await rows(sql`select 1 from nodes where owner_id = ${o} and parent_id is not distinct from ${parent}::uuid and name = ${n} and trashed_at is null`);
    if (!r.length) return n;
  }
}

// The whole tree in memory (a personal drive is small) with helpers for paths and visibility.
export async function tree(o: string) {
  await init();
  const all = await rows(sql`select * from nodes where owner_id = ${o}`);
  const byId = new Map(all.map((r) => [r.id, r]));
  const path = (r: Row): string => (r.parent_id ? path(byId.get(r.parent_id)!) : "") + r.name + (r.is_folder ? "/" : "");
  // Live = this item and every ancestor are outside the trash.
  const live = (r: Row): boolean => !r.trashed_at && (!r.parent_id || live(byId.get(r.parent_id)!));
  const key = (r: Row) => (r.trashed_at ? TRASH : "") + path(r);
  const out = (r: Row) => ({ key: key(r), size: Number(r.size), modified: r.is_folder ? undefined : new Date(r.modified_at).toISOString() });
  return { all, byId, path, live, key, out };
}

export async function putFile(o: string, parent: string | null, name: string, body: Buffer, type: string) {
  await init();
  const storage = `users/${o}/${randomUUID()}`;
  await s3.send(new PutObjectCommand({ Bucket: BUCKET, Key: storage, Body: body, ContentType: type || "application/octet-stream" }));
  await register(o, parent, name, storage, body.length);
}

// Records bytes already in B2 as a file (overwriting a same-named one); deletes the bytes if that fails.
export async function register(o: string, parent: string | null, name: string, storage: string, size: number) {
  await init();
  try {
    // Two uploads of the same name can race on the unique index; the loser retries as an overwrite.
    for (let attempt = 0; ; attempt++) {
      try {
        const old = await rows(sql`select * from nodes where owner_id = ${o} and parent_id is not distinct from ${parent}::uuid and name = ${name} and trashed_at is null`);
        if (old[0]) {
          if (old[0].is_folder) throw new Error(`A folder named "${name}" already exists`);
          await sql`update nodes set storage_key = ${storage}, size = ${size}, modified_at = now() where id = ${old[0].id}`;
          if (old[0].storage_key) await removeKeys([old[0].storage_key]); // replaced file's bytes
        } else {
          await sql`insert into nodes (owner_id, parent_id, name, is_folder, size, storage_key) values (${o}, ${parent}, ${name}, false, ${size}, ${storage})`;
        }
        break;
      } catch (e) {
        if (attempt >= 3 || !String(e instanceof Error ? e.message : e).includes("duplicate key")) throw e;
      }
    }
  } catch (e) {
    await removeKeys([storage]);
    throw e;
  }
}

// Permanently delete rows (folders recursively) and the B2 bytes behind them.
export async function purge(o: string, ids: string[]) {
  if (!ids.length) return;
  const files = await rows<{ storage_key: string }>(sql`
    with recursive d as (select id, storage_key from nodes where owner_id = ${o} and id = any(${ids}::uuid[])
      union all select n.id, n.storage_key from nodes n join d on n.parent_id = d.id)
    select storage_key from d where storage_key is not null`);
  await sql`delete from nodes where owner_id = ${o} and id = any(${ids}::uuid[])`; // children cascade
  await removeKeys(files.map((f) => f.storage_key));
}
