import { kind } from "@/lib/file-types";
import { tree } from "@/lib/tree";
import { owner, unauthorized } from "@/lib/user";

const GROUP = { image: "Images", video: "Video", audio: "Audio", pdf: "Documents", text: "Documents" } as const;

export async function GET() {
  const o = await owner();
  if (!o) return unauthorized();
  try {
    const by: Record<string, number> = {};
    let used = 0;
    for (const r of (await tree(o)).all) {
      const size = Number(r.size);
      if (r.is_folder || !size) continue;
      used += size;
      const k = kind(r.name);
      const g = k ? GROUP[k] : "Other";
      by[g] = (by[g] ?? 0) + size;
    }
    return Response.json({ used, by });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "error" }, { status: 500 });
  }
}
