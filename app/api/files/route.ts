import { sql } from "@/lib/db";
import { owner, unauthorized } from "@/lib/user";
import { TRASH, folderId, freeName, node, purge, putFile, rows, tree, type Row } from "@/lib/tree";

const fail = (e: unknown) => {
  const m = e instanceof Error ? e.message : "error";
  // A concurrent request took the same name (unique index).
  if (m.includes("duplicate key")) return Response.json({ error: "That name is already taken" }, { status: 409 });
  return Response.json({ error: m }, { status: 500 });
};
const bad = (m: string) => Response.json({ error: m }, { status: 400 });
const clean = (s: string) => s.replace(/(^|\/)\.\.?(?=\/|$)/g, "");
const slash = (s: unknown) => String(s ?? "").replace(/\//g, "").trim();

// view: drive (one folder) | recent | starred | trash | search (needs q)
export async function GET(req: Request) {
  const o = await owner();
  if (!o) return unauthorized();
  try {
    const sp = new URL(req.url).searchParams;
    const view = sp.get("view") ?? "drive";
    const t = await tree(o);
    const starred = t.all.filter((r) => r.starred && t.live(r)).map(t.key);
    const split = (list: Row[]) => ({
      folders: list.filter((r) => r.is_folder).map(t.key),
      // Item count per folder; a trashed folder keeps all its children.
      counts: Object.fromEntries(list.filter((r) => r.is_folder).map((f) =>
        [t.key(f), t.all.filter((c) => c.parent_id === f.id && (f.trashed_at || !c.trashed_at)).length])),
      files: list.filter((r) => !r.is_folder).map(t.out),
      starred,
    });

    if (view === "drive") {
      const parent = await folderId(o, clean(sp.get("prefix") ?? ""));
      if (parent === undefined) return Response.json({ folders: [], files: [], starred });
      const kids = t.all.filter((r) => (r.parent_id ?? null) === parent && !r.trashed_at);
      return Response.json(split(kids));
    }
    if (view === "trash") {
      // Only the top of each trashed subtree; everything under it comes back with it.
      return Response.json(split(t.all.filter((r) => r.trashed_at && (!r.parent_id || t.live(t.byId.get(r.parent_id)!)))));
    }
    const live = t.all.filter(t.live);
    if (view === "recent") {
      const files = live.filter((r) => !r.is_folder).sort((a, b) => +new Date(b.modified_at) - +new Date(a.modified_at));
      return Response.json(split(files.slice(0, 50)));
    }
    if (view === "starred") return Response.json(split(live.filter((r) => r.starred)));
    const q = (sp.get("q") ?? "").toLowerCase();
    return Response.json(split(live.filter((r) => r.name.toLowerCase().includes(q))));
  } catch (e) {
    return fail(e);
  }
}

// multipart => upload file(s); json => create folder
export async function POST(req: Request) {
  const o = await owner();
  if (!o) return unauthorized();
  try {
    if (req.headers.get("content-type")?.includes("application/json")) {
      const { prefix = "", name } = await req.json();
      const parent = await folderId(o, clean(String(prefix)));
      if (parent === undefined) return bad("Folder not found");
      const n = slash(name);
      if (!n) return bad("Name required");
      const taken = await rows(sql`select 1 from nodes where owner_id = ${o} and parent_id is not distinct from ${parent}::uuid and name = ${n} and trashed_at is null`);
      if (taken.length) return bad(`"${n}" already exists`);
      await sql`insert into nodes (owner_id, parent_id, name, is_folder) values (${o}, ${parent}, ${n}, true)`;
      return Response.json({ ok: true });
    }
    const form = await req.formData();
    const parent = await folderId(o, clean(String(form.get("prefix") ?? "")));
    if (parent === undefined) return bad("Folder not found");
    for (const f of form.getAll("file") as File[]) {
      await putFile(o, parent, f.name.replace(/\//g, "_"), Buffer.from(await f.arrayBuffer()), f.type);
    }
    return Response.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}

// action: move | rename | trash | restore | star
export async function PATCH(req: Request) {
  const o = await owner();
  if (!o) return unauthorized();
  try {
    const b = await req.json();
    const keys: string[] = (b.keys ?? (b.key ? [b.key] : [])).map(clean);
    if (!keys.length) return bad("keys required");
    const t = await tree(o);
    const rowsFor: Row[] = [];
    for (const k of keys) {
      const r = await node(o, k);
      if (!r) return bad(`Not found: ${k}`);
      rowsFor.push(r);
    }

    if (b.action === "star") {
      await sql`update nodes set starred = ${!!b.on} where id = any(${rowsFor.map((r) => r.id)}::uuid[])`;
    } else if (b.action === "trash") {
      await sql`update nodes set trashed_at = now() where id = any(${rowsFor.map((r) => r.id)}::uuid[])`;
    } else if (b.action === "restore") {
      if (!keys.every((k) => k.startsWith(TRASH))) return bad("Not in trash");
      for (const r of rowsFor) {
        // Parent was trashed or deleted since: fall back to the root rather than losing the item.
        const parent = r.parent_id && t.live(t.byId.get(r.parent_id)!) ? r.parent_id : null;
        await sql`update nodes set trashed_at = null, parent_id = ${parent}, name = ${await freeName(o, parent, r.name)} where id = ${r.id}`;
      }
    } else if (b.action === "move") {
      const dest = await folderId(o, clean(String(b.dest ?? "")));
      if (dest === undefined) return bad("Destination not found");
      for (const r of rowsFor) {
        // No moving a folder into itself or its own subfolder.
        for (let c = dest; c; c = t.byId.get(c)!.parent_id) if (c === r.id) return bad("Cannot move a folder into itself");
        if ((r.parent_id ?? null) === dest) continue;
        await sql`update nodes set parent_id = ${dest}, name = ${await freeName(o, dest, r.name)} where id = ${r.id}`;
      }
    } else if (b.action === "rename") {
      const name = slash(b.name);
      if (!name) return bad("Name required");
      const r = rowsFor[0];
      if (name !== r.name) {
        if ((await freeName(o, r.parent_id, name)) !== name) return bad(`"${name}" already exists`);
        await sql`update nodes set name = ${name}, modified_at = case when is_folder then modified_at else now() end where id = ${r.id}`;
      }
    } else return bad("Unknown action");
    return Response.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}

// permanent delete; key ".trash/" empties the trash, a key ending in "/" deletes the folder recursively
export async function DELETE(req: Request) {
  const o = await owner();
  if (!o) return unauthorized();
  try {
    const key = clean(new URL(req.url).searchParams.get("key") ?? "");
    if (!key) return bad("key required");
    if (key === TRASH) {
      const t = await tree(o);
      await purge(o, t.all.filter((r) => r.trashed_at && (!r.parent_id || t.live(t.byId.get(r.parent_id)!))).map((r) => r.id));
    } else {
      const r = await node(o, key);
      if (!r) return bad("Not found");
      await purge(o, [r.id]);
    }
    return Response.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
