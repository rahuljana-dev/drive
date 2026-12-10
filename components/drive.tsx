"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import { ContextMenu } from "@base-ui/react/context-menu";
import { useTheme } from "next-themes";
import {
  ArrowDown, ArrowUp, ArrowUpDown, Clock, Download, File as FileIcon, FileText, Film, Folder, FolderInput, FolderOpen,
  FolderPlus, HardDrive, Image as ImageIcon, LayoutGrid, Link2, List, MoreVertical, Music, Pencil,
  Check, ChevronDown, CircleAlert, LogOut, Menu, Moon, Plus, Search, Star, Sun, Trash2, Undo2, Upload, X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { MoveDialog } from "@/components/move-dialog";
import { PreviewDialog } from "@/components/preview-dialog";
import { kind } from "@/lib/file-types";
import Link from "next/link";
import { ProfileForm } from "@/components/profile-form";
import { authClient } from "@/lib/auth/client";

type View = "drive" | "recent" | "starred" | "trash";
type Item = { key: string; folder: boolean; size: number; modified?: string; count?: number };
type Sort = { by: "name" | "size" | "modified"; asc: boolean };
type Prompt = { title: string; value: string; submit: (v: string) => void };
type Usage = { used: number; by: Record<string, number> };
type Up = { id: string; name: string; size: number; pct: number; status: "up" | "done" | "error"; error?: string };

const NAV: { v: View; label: string; icon: typeof HardDrive }[] = [
  { v: "drive", label: "My Drive", icon: HardDrive },
  { v: "recent", label: "Recent", icon: Clock },
  { v: "starred", label: "Starred", icon: Star },
  { v: "trash", label: "Trash", icon: Trash2 },
];

const EMPTY: Record<View, [string, string]> = {
  drive: ["This folder is empty", "Drop files here or use Upload"],
  recent: ["No files yet", "Files you add show up here"],
  starred: ["Nothing starred", "Star files and folders to find them fast"],
  trash: ["Trash is empty", "Deleted items stay here until you remove them"],
};

const SEGMENT = ["bg-primary", "bg-foreground/70", "bg-foreground/45", "bg-foreground/25", "bg-foreground/12"];

const base = (key: string) => key.split("/").filter(Boolean).pop()!;
const parent = (key: string) => key.slice(0, key.lastIndexOf("/", key.length - 2) + 1).replace(/^\.trash\//, "");
const bytes = (n: number) =>
  n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : n < 1073741824 ? `${(n / 1048576).toFixed(1)} MB` : `${(n / 1073741824).toFixed(2)} GB`;
const date = (d?: string) => d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "";
// One file -> its normal download; several items or a folder -> a zip streamed by the server.
const downloadHref = (items: { key: string; folder: boolean }[]) =>
  items.length === 1 && !items[0].folder
    ? `/api/download?key=${encodeURIComponent(items[0].key)}`
    : `/api/zip?${items.map((i) => `key=${encodeURIComponent(i.key)}`).join("&")}`;
const downloadToast = (items: { key: string; folder: boolean }[]) =>
  toast.success(items.length === 1 ? (items[0].folder ? `Preparing “${base(items[0].key)}.zip”` : `Downloading “${base(items[0].key)}”`) : `Preparing zip of ${items.length} items`,
    { description: "Your browser will save it shortly" });
const pct = (f: number) => (f > 0 && f < 0.01 ? "<1%" : `${Math.round(f * 100)}%`);
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

// Roomier rows for the dropdown menus (three-dot and sort).
const ITEM = "h-9 gap-2.5 rounded-lg px-3 text-sm";
const ROW = "transition-colors duration-150 ease-drive";

function Icon({ item, className = "size-5" }: { item: Item; className?: string }) {
  if (item.folder) return <Folder className={`${className} text-muted-foreground`} strokeWidth={1.5} />;
  const k = kind(item.key);
  const I = k ? { image: ImageIcon, video: Film, audio: Music, pdf: FileText, text: FileText }[k] : FileIcon;
  return <I className={`${className} text-muted-foreground`} strokeWidth={1.5} />;
}

// The file-type icon is shown right away; the image replaces it once loaded, with no transition, so there is no empty box.
function Thumb({ item }: { item: Item }) {
  const [ready, setReady] = useState(false);
  return (
    <div className="relative flex h-32 items-center justify-center bg-muted">
      <Icon item={item} className="size-14" />
      {!item.folder && kind(item.key) === "image" && (
        <img
          ref={(el) => { if (el?.complete && el.naturalWidth) setReady(true); }}
          src={`/api/download?key=${encodeURIComponent(item.key)}&inline=1`}
          alt="" loading="lazy" draggable={false} onLoad={() => setReady(true)}
          className={`absolute inset-0 h-full w-full object-cover ${ready ? "opacity-100" : "opacity-0"}`}
        />
      )}
    </div>
  );
}

function PromptDialog({ p, onClose }: { p: Prompt; onClose: () => void }) {
  const [v, setV] = useState(p.value);
  const go = () => { if (v.trim()) { p.submit(v.trim()); onClose(); } };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>{p.title}</DialogTitle></DialogHeader>
        <Input className="h-10" autoFocus value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === "Enter" && go()} />
        <DialogFooter><Button className="h-9" disabled={!v.trim()} onClick={go}>Save</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function Drive() {
  // The page and folder are the URL: /, /recent, /starred, /trash, /folder/<path>.
  const pathname = usePathname();
  const router = useRouter();
  const seg = pathname.split("/").filter(Boolean).map(decodeURIComponent);
  const view: View = seg[0] === "recent" || seg[0] === "starred" || seg[0] === "trash" ? seg[0] : "drive";
  const prefix = view === "drive" && seg[0] === "folder" && seg.length > 1 ? seg.slice(1).join("/") + "/" : "";
  const go = (v: View, p = "") =>
    router.push(v !== "drive" ? `/${v}` : p ? `/folder/${p.split("/").filter(Boolean).map(encodeURIComponent).join("/")}` : "/");
  const [query, setQuery] = useState("");
  const [navOpen, setNavOpen] = useState(false);
  const [storageOpen, setStorageOpen] = useState(false);
  useEffect(() => { try { setStorageOpen(localStorage.getItem("drive-storage") === "1"); } catch {} }, []);
  const toggleStorage = () => setStorageOpen((o) => {
    try { localStorage.setItem("drive-storage", o ? "0" : "1"); } catch {}
    return !o;
  });
  const user = authClient.useSession().data?.user;
  const [hoverSeg, setHoverSeg] = useState<number | null>(null);
  const storageShown = storageOpen;
  const [q, setQ] = useState(""); // debounced query
  const [items, setItems] = useState<Item[]>([]);
  const [starred, setStarred] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [sort, setSort] = useState<Sort>({ by: "name", asc: true });
  const [grid, setGridState] = useState(false);
  // Remembered across reloads; read after mount so server and client markup match.
  useEffect(() => { try { setGridState(localStorage.getItem("drive-view") === "grid"); } catch {} }, []);
  const setGrid = (g: boolean) => { setGridState(g); try { localStorage.setItem("drive-view", g ? "grid" : "list"); } catch {} };
  const [usage, setUsage] = useState<Usage | null>(null);
  const [uploads, setUploads] = useState<Up[]>([]);
  const [panelOpen, setPanelOpen] = useState(true);
  const [dragging, setDragging] = useState(false);
  const [dragKeys, setDragKeys] = useState<string[]>([]); // items being dragged inside the app
  const [dropOver, setDropOver] = useState<string | null>(null); // folder key under the pointer ("" = root)
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const [sure, setSure] = useState<{ text: string; run: () => void } | null>(null); // in-app confirm (window.confirm is blocked in some webviews)
  const [moving, setMoving] = useState<string[] | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []); // theme is unknown on the server
  const dark = mounted && resolvedTheme === "dark";

  useEffect(() => {
    const t = setTimeout(() => setQ(query.trim()), 300);
    return () => clearTimeout(t);
  }, [query]);

  const load = useCallback(async () => {
    setLoading(true);
    const p = new URLSearchParams(q ? { view: "search", q } : { view, prefix });
    const r = await fetch(`/api/files?${p}`);
    const j = await r.json();
    if (!r.ok) toast.error(j.error);
    else {
      setItems([
        ...j.folders.map((key: string) => ({ key, folder: true, size: 0, count: j.counts?.[key] ?? 0 })),
        ...j.files.map((f: Omit<Item, "folder">) => ({ ...f, folder: false })),
      ]);
      setStarred(new Set(j.starred));
      setSelected(new Set());
    }
    setLoading(false);
  }, [view, prefix, q]);

  const loadUsage = useCallback(() => {
    fetch("/api/usage").then((r) => r.json()).then((j) => setUsage(j.by ? j : null));
  }, []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { loadUsage(); }, [loadUsage]);

  const done = () => { load(); loadUsage(); };
  const doneRef = useRef(done);
  const dropRef = useRef<{ upload: typeof upload; ok: boolean }>({ upload: async () => {}, ok: false });

  const mutate = async (req: Promise<Response>, ok: string) => {
    const r = await req;
    if (r.ok) toast.success(ok);
    else toast.error((await r.json()).error);
    done();
  };
  const patch = (body: object, ok: string) =>
    mutate(fetch("/api/files", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }), ok);

  const restore = (keys: string[]) => patch({ action: "restore", keys }, "Restored");
  // Trash is a soft delete, so the toast can offer Undo by restoring the same keys from .trash/.
  const trash = async (keys: string[]) => {
    const r = await fetch("/api/files", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "trash", keys }) });
    if (r.ok) {
      toast.success(keys.length === 1 ? `“${base(keys[0])}” moved to trash` : `${plural(keys.length, "item")} moved to trash`, {
        action: { label: "Undo", onClick: () => restore(keys.map((k) => ".trash/" + k)) },
      });
    } else toast.error((await r.json()).error);
    done();
  };
  const star = (key: string) => patch({ action: "star", key, on: !starred.has(key) }, starred.has(key) ? "Star removed" : "Starred");
  const forever = (keys: string[]) =>
    setSure({
      text: `Permanently delete ${plural(keys.length, "item")}? This cannot be undone.`,
      run: () => mutate(
        Promise.all(keys.map((k) => fetch(`/api/files?key=${encodeURIComponent(k)}`, { method: "DELETE" }))).then(
          (rs) => rs.find((r) => !r.ok) ?? rs[0],
        ),
        "Deleted permanently",
      ),
    });

  const patchUp = (id: string, p: Partial<Up>) => setUploads((u) => u.map((x) => (x.id === id ? { ...x, ...p } : x)));

  // Bytes go straight from the browser to B2 (presigned PUT); the server only signs and records the file.
  const uploadOne = async (file: File, dest: string, id: string) => {
    const step = async (b: object) => {
      const r = await fetch("/api/upload", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ prefix: dest, name: file.name, ...b }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error ?? "Upload failed");
      return j;
    };
    try {
      const { url, storage, type } = await step({ step: "sign", type: file.type });
      await new Promise<void>((resolve, reject) => {
        const x = new XMLHttpRequest();
        x.open("PUT", url);
        x.setRequestHeader("content-type", type);
        x.upload.onprogress = (e) => e.lengthComputable && patchUp(id, { pct: Math.round((e.loaded / e.total) * 100) });
        x.onload = () => (x.status < 300 ? resolve() : reject(new Error("Upload failed")));
        x.onerror = () => reject(new Error("Upload failed"));
        x.send(file);
      });
      await step({ step: "done", storage });
      patchUp(id, { pct: 100, status: "done" });
    } catch (e) {
      patchUp(id, { status: "error", error: e instanceof Error ? e.message : "Upload failed" });
    }
  };

  // Up to 3 files in flight; each gets its own progress row.
  const parentOf = (k: string) => k.slice(0, k.lastIndexOf("/", k.length - 2) + 1);

  // Drag-and-drop move, with Undo that sends everything back to where it came from.
  const moveInto = async (keys: string[], dest: string) => {
    const mv = keys.filter((k) => parentOf(k) !== dest && !(k.endsWith("/") && dest.startsWith(k)));
    if (!mv.length) return;
    const r = await fetch("/api/files", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "move", keys: mv, dest }) });
    if (!r.ok) toast.error((await r.json()).error);
    else {
      const where = dest ? base(dest) : "My Drive";
      toast.success(mv.length === 1 ? `“${base(mv[0])}” moved to ${where}` : `${plural(mv.length, "item")} moved to ${where}`, {
        action: {
          label: "Undo",
          onClick: async () => {
            const back = new Map<string, string[]>();
            for (const k of mv) back.set(parentOf(k), [...(back.get(parentOf(k)) ?? []), dest + base(k) + (k.endsWith("/") ? "/" : "")]);
            for (const [to, ks] of back)
              await fetch("/api/files", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "move", keys: ks, dest: to }) });
            done();
          },
        },
      });
    }
    done();
  };

  const upload = async (files: FileList | File[]) => {
    const dest = prefix;
    const entries = Array.from(files).map((file) => ({ file, id: Math.random().toString(36).slice(2) }));
    if (!entries.length) return;
    setUploads((u) => [
      ...u.filter((x) => x.status === "up"),
      ...entries.map(({ file, id }) => ({ id, name: file.name, size: file.size, pct: 0, status: "up" as const })),
    ]);
    setPanelOpen(true);
    const queue = [...entries];
    await Promise.all(
      Array.from({ length: Math.min(3, queue.length) }, async () => {
        for (let e; (e = queue.shift()); ) await uploadOne(e.file, dest, e.id);
      }),
    );
    doneRef.current();
  };

  const share = async (key: string) => {
    const j = await (await fetch(`/api/share?key=${encodeURIComponent(key)}`)).json();
    try {
      await navigator.clipboard.writeText(j.url);
      toast.success(`Link copied, valid for ${j.days} days`);
    } catch {
      toast.message("Copy this link", { description: j.url, duration: 30000 });
    }
  };

  const open = (it: Item) => {
    if (it.folder) { setQuery(""); go("drive", it.key); }
    else setPreview(it.key);
  };

  const sorted = [...items].sort((a, b) => {
    if (a.folder !== b.folder) return a.folder ? -1 : 1;
    const c = sort.by === "name" ? base(a.key).localeCompare(base(b.key))
      : sort.by === "size" ? a.size - b.size
      : (a.modified ?? "").localeCompare(b.modified ?? "");
    return sort.asc ? c : -c;
  });

  const parts = prefix.split("/").filter(Boolean);
  const inFolder = view === "drive" && !q;
  const newFolder = () => setPrompt({ title: "New folder", value: "", submit: (name) =>
                mutate(fetch("/api/files", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ prefix, name }) }), "Folder created") });
  const sel = [...selected];

  // Drag on empty space to draw a box and select every item it touches (Shift/Cmd adds to the selection).
  const [band, setBand] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const startBand = (e: React.MouseEvent) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest("button,input,a,label,[data-key],[role=menu]")) return;
    const x0 = e.clientX, y0 = e.clientY;
    const base = e.shiftKey || e.metaKey || e.ctrlKey ? new Set(selected) : new Set<string>();
    let moved = false;
    const move = (m: MouseEvent) => {
      if (!moved && Math.hypot(m.clientX - x0, m.clientY - y0) < 4) return;
      moved = true;
      const r = { x: Math.min(x0, m.clientX), y: Math.min(y0, m.clientY), w: Math.abs(m.clientX - x0), h: Math.abs(m.clientY - y0) };
      setBand(r);
      const next = new Set(base);
      document.querySelectorAll<HTMLElement>("[data-key]").forEach((el) => {
        const b = el.getBoundingClientRect();
        if (b.left < r.x + r.w && b.right > r.x && b.top < r.y + r.h && b.bottom > r.y) next.add(el.dataset.key!);
      });
      setSelected(next);
    };
    const up = () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
      setBand(null);
      if (!moved && base.size === 0) setSelected(new Set()); // plain click on empty space clears
    };
    e.preventDefault(); // no text selection while dragging
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
  };
  const toggle = (k: string) => setSelected((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const nFolders = items.filter((i) => i.folder).length;

  const title = q ? `Results for “${q}”` : inFolder && parts.length ? parts[parts.length - 1] : NAV.find((n) => n.v === view)!.label;
  const sortBy = (by: Sort["by"]) => setSort((s) => ({ by, asc: s.by === by ? !s.asc : true }));

  useEffect(() => {
    doneRef.current = done;
    dropRef.current = { upload, ok: inFolder };
  });

  // Window-level drag tracking so the drop zone covers the whole screen.
  useEffect(() => {
    let depth = 0;
    let inner = false; // a drag that started inside the page (e.g. an image) is not an upload
    const files = (e: DragEvent) => !inner && !!e.dataTransfer?.types.includes("Files");
    const start = () => { inner = true; };
    const end = () => { inner = false; depth = 0; setDragging(false); };
    const enter = (e: DragEvent) => { if (files(e)) { e.preventDefault(); depth++; setDragging(true); } };
    const over = (e: DragEvent) => { if (files(e)) e.preventDefault(); };
    const leave = (e: DragEvent) => { if (files(e) && --depth <= 0) { depth = 0; setDragging(false); } };
    const drop = (e: DragEvent) => {
      if (!files(e)) return; // dragend resets `inner` afterwards
      e.preventDefault();
      depth = 0;
      setDragging(false);
      if (dropRef.current.ok) dropRef.current.upload(e.dataTransfer!.files);
    };
    window.addEventListener("dragstart", start);
    window.addEventListener("dragend", end);
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragover", over);
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragstart", start);
      window.removeEventListener("dragend", end);
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragover", over);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("drop", drop);
    };
  }, []);

  // Clear the panel a few seconds after everything finished without errors.
  const active = uploads.filter((u) => u.status === "up").length;
  const failed = uploads.filter((u) => u.status === "error").length;
  useEffect(() => {
    if (!uploads.length || active || failed) return;
    const t = setTimeout(() => setUploads([]), 4000);
    return () => clearTimeout(t);
  }, [uploads, active, failed]);

  const DRAG = "application/x-drive-keys";
  const isDrag = (e: React.DragEvent) => e.dataTransfer.types.includes(DRAG);
  const dropProps = (target: string) => ({
    onDragOver: (e: React.DragEvent) => { if (!isDrag(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = "move"; setDropOver(target); },
    onDragLeave: (e: React.DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropOver((t) => (t === target ? null : t)); },
    onDrop: (e: React.DragEvent) => {
      if (!isDrag(e)) return;
      e.preventDefault();
      e.stopPropagation();
      const keys: string[] = JSON.parse(e.dataTransfer.getData(DRAG));
      setDropOver(null);
      setDragKeys([]);
      moveInto(keys, target);
    },
  });
  // List rows have no thumbnail, so warm one on hover for the drag preview.
  const preloaded = useRef(new Map<string, HTMLImageElement>()).current;
  const dragProps = (it: Item) => view === "trash" ? {} : {
    draggable: true,
    onMouseEnter: () => {
      if (kind(it.key) !== "image" || preloaded.has(it.key)) return;
      const im = new Image();
      im.src = `/api/download?key=${encodeURIComponent(it.key)}&inline=1`;
      preloaded.set(it.key, im);
    },
    onDragStart: (e: React.DragEvent) => {
      const keys = selected.has(it.key) ? [...selected] : [it.key];
      e.dataTransfer.setData(DRAG, JSON.stringify(keys));
      e.dataTransfer.effectAllowed = "move";
      setDragKeys(keys);
      // Mini card (same look as a grid card) instead of the browser's raw screenshot.
      const chip = document.createElement("div");
      chip.className = "fixed -left-[999px] top-0 w-40 overflow-hidden rounded-xl border bg-card text-foreground shadow-xl";
      const thumb = document.createElement("div");
      thumb.className = "relative flex h-20 items-center justify-center bg-muted text-muted-foreground";
      const pic = (e.currentTarget as HTMLElement).querySelector("img") ?? preloaded.get(it.key);
      if (pic?.complete && pic.naturalWidth) {
        const c = pic.cloneNode() as HTMLImageElement;
        c.className = "h-full w-full object-cover";
        thumb.appendChild(c);
      } else {
        thumb.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${it.folder ? '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>' : '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/>'}</svg>`;
      }
      const label = document.createElement("div");
      label.className = "truncate px-3 py-2 text-sm";
      label.textContent = base(it.key);
      chip.append(thumb, label);
      if (keys.length > 1) {
        const n = document.createElement("span");
        n.className = "absolute right-2 top-2 rounded-full bg-primary px-2 py-0.5 text-xs text-primary-foreground";
        n.textContent = String(keys.length);
        thumb.appendChild(n);
      }
      document.body.appendChild(chip);
      e.dataTransfer.setDragImage(chip, 80, 50);
      setTimeout(() => chip.remove());
    },
    onDragEnd: () => { setDragKeys([]); setDropOver(null); },
  };
  // Only folders that are not themselves being dragged accept drops.
  const folderDrop = (it: Item) => (it.folder && !dragKeys.includes(it.key) ? dropProps(it.key) : {});
  const over = (target: string) => dropOver === target;

  const entries = (it: Item) => (
    <>
        {view === "trash" ? (
          <>
            <DropdownMenuItem className={ITEM} onClick={() => restore([it.key])}><Undo2 /> Restore</DropdownMenuItem>
            <DropdownMenuItem className={ITEM} variant="destructive" onClick={() => forever([it.key])}><Trash2 /> Delete forever</DropdownMenuItem>
          </>
        ) : (
          <>
            <DropdownMenuItem className={ITEM} onClick={() => downloadToast([it])} render={<a href={downloadHref([it])} />}><Download /> Download</DropdownMenuItem>
            {!it.folder && <DropdownMenuItem className={ITEM} onClick={() => share(it.key)}><Link2 /> Copy share link</DropdownMenuItem>}
            <DropdownMenuItem className={ITEM} onClick={() => star(it.key)}><Star /> {starred.has(it.key) ? "Remove star" : "Add star"}</DropdownMenuItem>
            <DropdownMenuItem className={ITEM} onClick={() => setPrompt({ title: "Rename", value: base(it.key), submit: (name) => patch({ action: "rename", key: it.key, name }, "Renamed") })}>
              <Pencil /> Rename
            </DropdownMenuItem>
            <DropdownMenuItem className={ITEM} onClick={() => setMoving([it.key])}><FolderInput /> Move to…</DropdownMenuItem>
            <DropdownMenuItem className={ITEM} variant="destructive" onClick={() => trash([it.key])}><Trash2 /> Move to trash</DropdownMenuItem>
          </>
        )}
    </>
  );
  // Right-click menu: same actions, opens at the pointer.
  const ctx = (it: Item) => (
    <DropdownMenuContent className="w-auto min-w-52 rounded-xl p-1">
      <DropdownMenuItem className={ITEM} onClick={() => open(it)}><FolderOpen /> Open</DropdownMenuItem>
      {entries(it)}
    </DropdownMenuContent>
  );
  const menu = (it: Item) => (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon" className="text-muted-foreground" aria-label="Actions" />}>
        <MoreVertical />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={grid ? 12 : 4} className="w-auto min-w-52 rounded-xl p-1">
        {entries(it)}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const check = (it: Item, cls = "") => (
    <input type="checkbox" className={`size-4 shrink-0 accent-primary ${cls}`} aria-label={`Select ${base(it.key)}`}
      checked={selected.has(it.key)} onChange={() => toggle(it.key)} />
  );

  const head = (by: Sort["by"], label: string, cls: string) => (
    <button onClick={() => sortBy(by)} className={`flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground ${ROW} ${cls}`}>
      {label}
      {sort.by === by && (sort.asc ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />)}
    </button>
  );

  const segments = usage ? Object.entries(usage.by).sort((a, b) => b[1] - a[1]) : [];
  const total = segments.reduce((n, [, v]) => n + v, 0) || 1;

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <div className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-sidebar px-3 md:hidden">
        <Button variant="ghost" size="icon" aria-label="Open menu" onClick={() => setNavOpen(true)}><Menu /></Button>
        <Folder className="size-6 text-primary" strokeWidth={1.5} />
        <span className="text-base leading-none font-medium">Drive</span>
      </div>
      {inFolder && (
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button size="icon" aria-label="Create new" className="fixed right-4 bottom-4 z-30 size-14 rounded-full shadow-lg sm:hidden" />}><Plus className="size-6" /></DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="end" className="min-w-52 rounded-xl p-1">
            <DropdownMenuItem className={ITEM} onClick={newFolder}><FolderPlus /> New folder</DropdownMenuItem>
            <DropdownMenuItem className={ITEM} onClick={() => input.current?.click()}><Upload /> Upload files</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {navOpen && <div className="fixed inset-0 z-40 bg-black/50 md:hidden" onClick={() => setNavOpen(false)} />}
      <aside className={`flex flex-col gap-5 overflow-y-auto border-r bg-sidebar p-3 max-md:fixed max-md:inset-y-0 max-md:left-0 max-md:z-50 max-md:w-72 max-md:transition-transform md:sticky md:top-0 md:h-screen md:w-64 md:shrink-0 ${navOpen ? "" : "max-md:-translate-x-full"}`}>
        <div className="flex h-9 items-center gap-2 px-2">
          <Folder className="size-6 text-primary" strokeWidth={1.5} />
          <span className="mr-auto text-base leading-none font-medium">Drive</span>
        </div>
        <div className="relative">
          <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" strokeWidth={1.5} />
          <Input className="h-9 bg-card px-9" placeholder="Search" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") setQuery(""); }} />
          {query && (
            <button type="button" aria-label="Clear search" onClick={() => setQuery("")}
              className="absolute right-2 top-2 grid size-5 place-items-center rounded text-muted-foreground hover:bg-foreground/10 hover:text-foreground">
              <X className="size-3.5" />
            </button>
          )}
        </div>
        <hr className="border-t border-foreground/15" />
        <nav className="flex flex-col gap-0.5">
          {NAV.map(({ v, label, icon: I }) => {
            const active = view === v && !q && seg[0] !== "profile";
            return (
              <button key={v} aria-current={active ? "page" : undefined} {...(v === "drive" ? dropProps("") : {})}
                onClick={() => { setQuery(""); setNavOpen(false); go(v); }}
                className={`flex h-10 shrink-0 items-center gap-3 rounded-lg px-3 text-sm font-medium ${ROW} ${active
                  ? "bg-foreground/[.07] font-semibold text-foreground"
                  : "text-muted-foreground hover:bg-foreground/[.04] hover:text-foreground"} ${v === "drive" && over("") ? "bg-primary/15 text-foreground shadow-[inset_0_0_0_1.5px_var(--primary)]" : ""}`}>
                <I className={`size-4 ${active ? "text-primary" : "text-muted-foreground"}`} strokeWidth={1.5} /> {label}
              </button>
            );
          })}
        </nav>
        <div className="mt-auto flex flex-col gap-5 pb-3">
      <div className="-mb-2 flex items-center gap-1 px-3">
      <Link href="/profile" className="flex min-w-0 flex-1 items-center gap-3 py-1.5 hover:opacity-80">
        <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary/15 text-[11px] font-medium text-primary">
          {(user?.name || user?.email || "?").slice(0, 1).toUpperCase()}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm leading-4">{user?.name ?? "\u00a0"}</span>
          <span className="block truncate text-xs text-muted-foreground">{user?.email ?? "\u00a0"}</span>
        </span>
      </Link>
        <button type="button" aria-label="Sign out" title="Sign out"
          onClick={async () => { await authClient.signOut(); location.href = "/sign-in"; }}
          className="-mr-2 grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-foreground/5 hover:text-foreground">
          <LogOut className="size-4" strokeWidth={1.5} />
        </button>
      </div>
      <hr className="border-t border-foreground/15" />
        <div className="flex flex-col gap-3 px-3">
          <button type="button" aria-expanded={storageShown} onClick={toggleStorage} className="flex flex-col gap-3 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
            <div className="flex items-center gap-1.5">
              <span className="mr-auto text-xs text-muted-foreground">Storage</span>
              {usage ? <span className="font-mono text-xs">{bytes(usage.used)}</span> : <Skeleton className="h-3 w-12 bg-foreground/[.08]" />}
              <ChevronDown className={`size-3.5 text-muted-foreground transition-transform ${storageShown ? "rotate-180" : ""}`} />
            </div>
            <div className="group/bar relative flex h-1.5 w-full gap-0.5 rounded-full bg-foreground/8" onMouseLeave={() => setHoverSeg(null)}>
              {segments.map(([name, v], i) => (
                <div key={name} onMouseEnter={() => setHoverSeg(i)}
                  className={`-my-1 min-w-1 origin-center py-1 transition-all duration-150 first:rounded-l-full last:rounded-r-full group-hover/bar:opacity-40 hover:scale-y-150 hover:opacity-100! ${hoverSeg === i ? "opacity-100!" : ""}`}
                  style={{ width: `${(v / total) * 100}%` }}>
                  <div className={`h-1.5 ${SEGMENT[i] ?? SEGMENT[4]} ${i === 0 ? "rounded-l-full" : ""} ${i === segments.length - 1 ? "rounded-r-full" : ""}`} />
                </div>
              ))}
              {hoverSeg !== null && segments[hoverSeg] && (() => {
                const before = segments.slice(0, hoverSeg).reduce((n, [, v]) => n + v, 0);
                const c = ((before + segments[hoverSeg][1] / 2) / total) * 100; // segment centre, % of bar
                return (
                  <span className="pointer-events-none absolute bottom-full z-10 mb-3 flex animate-in items-center gap-2 rounded-lg border bg-popover px-3 py-2 text-xs whitespace-nowrap text-popover-foreground shadow-lg fade-in zoom-in-95 slide-in-from-bottom-1 duration-150"
                    style={{ left: `${c}%`, translate: `-${c}% 0` }}>
                    <span className={`size-2 rounded-full ${SEGMENT[hoverSeg] ?? SEGMENT[4]}`} />
                    <span className="font-medium">{segments[hoverSeg][0]}</span>
                    <span className="font-mono text-muted-foreground">{bytes(segments[hoverSeg][1])} · {pct(segments[hoverSeg][1] / total)}</span>
                    <span className="absolute top-full size-2 -translate-x-1/2 -translate-y-1/2 rotate-45 border-r border-b bg-popover" style={{ left: `clamp(12px, ${c}%, calc(100% - 12px))` }} />
                  </span>
                );
              })()}
            </div>
          </button>
          <ul className={`flex-col gap-1.5 ${storageShown ? "flex animate-in fade-in slide-in-from-top-1 duration-200" : "hidden"}`}>
            {segments.map(([name, v], i) => (
              <li key={name} className="flex items-center gap-2 text-xs text-foreground/70">
                <span className={`size-2 rounded-full ${SEGMENT[i] ?? SEGMENT[4]}`} />
                <span className="flex-1">{name}</span>
                <span className="font-mono text-muted-foreground">{bytes(v)}</span>
              </li>
            ))}
          </ul>
        </div>
          <div className="flex items-center gap-3 px-3 text-sm text-muted-foreground">
            <Moon className="size-4" strokeWidth={1.5} />
            <span className="flex-1">Dark mode</span>
            <button type="button" role="switch" aria-checked={dark} aria-label="Dark mode" onClick={() => setTheme(dark ? "light" : "dark")}
              className={`relative h-5 w-9 rounded-full transition-colors ${dark ? "bg-primary" : "bg-foreground/20"}`}>
              <span className={`absolute top-0.5 left-0.5 size-4 rounded-full bg-white shadow transition-transform ${dark ? "translate-x-4" : ""}`} />
            </button>
          </div>
        </div>
      </aside>

      {seg[0] === "profile" ? <ProfileForm /> : (
      <ContextMenu.Root>
      <ContextMenu.Trigger render={<main
        onMouseDown={startBand}
        className="mx-auto flex w-full min-w-0 max-w-6xl flex-1 flex-col p-4 sm:p-8"
      />}>
        <div className="sticky top-14 z-20 md:top-0 -mx-4 -mt-4 flex flex-wrap items-center gap-3 bg-background px-4 pt-3 pb-4 sm:-mx-8 sm:-mt-8 sm:px-8 sm:pt-8">
          <div className="mr-auto flex min-w-0 flex-col gap-2">
            <div className="h-4 sm:h-5">
            {inFolder && parts.length > 0 && (
              <Breadcrumb>
                <BreadcrumbList className="gap-1.5 text-[13px] sm:gap-1.5">
                  <BreadcrumbItem>
                    <BreadcrumbLink className={over("") ? "rounded bg-primary/15 px-1 text-primary" : ""} render={<button onClick={() => go("drive")} {...dropProps("")} />}>My Drive</BreadcrumbLink>
                  </BreadcrumbItem>
                  {parts.slice(0, -1).map((p, i) => (
                    <span key={i} className="contents">
                      <BreadcrumbSeparator />
                      <BreadcrumbItem>
                        <BreadcrumbLink className={over(parts.slice(0, i + 1).join("/") + "/") ? "rounded bg-primary/15 px-1 text-primary" : ""}
                          render={<button onClick={() => go("drive", parts.slice(0, i + 1).join("/") + "/")} {...dropProps(parts.slice(0, i + 1).join("/") + "/")} />}>{p}</BreadcrumbLink>
                      </BreadcrumbItem>
                    </span>
                  ))}
                  <BreadcrumbSeparator />
                  <BreadcrumbItem><BreadcrumbPage>{parts[parts.length - 1]}</BreadcrumbPage></BreadcrumbItem>
                </BreadcrumbList>
              </Breadcrumb>
            )}
            </div>
            <h1 className="truncate text-[28px] leading-8 font-medium tracking-[-0.01em]">{title}</h1>
            <p className="h-4 font-mono text-xs text-muted-foreground">
              {!loading && sorted.length > 0 && [nFolders && plural(nFolders, "folder"), sorted.length - nFolders && plural(sorted.length - nFolders, "file")].filter(Boolean).join(" · ")}
            </p>
          </div>

          {sel.length > 0 ? (
            <div className="sm:mt-7 flex h-9 items-center gap-2">
              <span className="mr-2 text-sm text-muted-foreground">{sel.length} selected</span>
              {view === "trash" ? (
                <>
                  <Button variant="outline" className="h-9 bg-card" onClick={() => restore(sel)}><Undo2 /> Restore</Button>
                  <Button variant="outline" className="h-9 bg-card text-destructive" onClick={() => forever(sel)}><Trash2 /> Delete forever</Button>
                </>
              ) : (
                <>
                  <Button variant="outline" className="h-9 bg-card" nativeButton={false} onClick={() => downloadToast(sel.map((key) => ({ key, folder: key.endsWith("/") })))} render={<a href={downloadHref(sel.map((key) => ({ key, folder: key.endsWith("/") })))} />}><Download /> Download</Button>
                  <Button variant="outline" className="h-9 bg-card" onClick={() => setMoving(sel)}><FolderInput /> Move</Button>
                  <Button variant="outline" className="h-9 bg-card" onClick={() => trash(sel)}><Trash2 /> Trash</Button>
                </>
              )}
              <Button variant="ghost" size="icon" className="size-9 text-muted-foreground" aria-label="Clear selection" onClick={() => setSelected(new Set())}><X /></Button>
            </div>
          ) : (
            <div className="sm:mt-7 flex items-center gap-2">
              {view === "trash" && !q && items.length > 0 && (
                <Button variant="outline" className="h-9 bg-card" onClick={() => forever([".trash/"])}><Trash2 /> Empty trash</Button>
              )}
              {grid && (
                <DropdownMenu>
                  <DropdownMenuTrigger render={<Button variant="outline" className="h-9 bg-card" />}><ArrowUpDown /> Sort</DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-auto min-w-52 rounded-xl p-1">
                    {(["name", "size", "modified"] as const).map((by) => (
                      <DropdownMenuItem className={ITEM} key={by} onClick={() => sortBy(by)}>
                        <span className="flex-1">{by[0].toUpperCase() + by.slice(1)}</span>
                        {sort.by === by && (sort.asc ? <ArrowUp /> : <ArrowDown />)}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
              <Button variant="outline" size="icon" className="size-9 bg-card" aria-label={grid ? "List view" : "Grid view"} onClick={() => setGrid(!grid)}>
                {grid ? <List /> : <LayoutGrid />}
              </Button>
            </div>
          )}
          {inFolder && sel.length === 0 && (
            <div className="hidden items-center gap-2 sm:mt-7 sm:flex">
              <Button variant="outline" className="h-9 bg-card px-3.5" onClick={newFolder}>
                <FolderPlus /> New folder
              </Button>
              <Button className="h-9 px-3.5" onClick={() => input.current?.click()}><Upload /> Upload</Button>
              <input ref={input} type="file" multiple hidden onChange={(e) => { if (e.target.files) upload(e.target.files); e.target.value = ""; }} />
            </div>
          )}
        </div>

        <div className={`animate-in fade-in slide-in-from-bottom-2 duration-300 ease-drive transition-none ${loading || sorted.length ? (grid ? "" : "overflow-hidden rounded-xl border bg-card") : "rounded-xl border border-dashed"}`}>
          {loading ? (
            grid ? (
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4" aria-busy="true">
                {Array.from({ length: 8 }, (_, i) => (
                  <div key={i} className="overflow-hidden rounded-xl border bg-card">
                    <Skeleton className="h-32 rounded-none bg-foreground/[.06]" />
                    <div className="flex flex-col gap-2 p-3">
                      <Skeleton className="h-4 w-2/3 bg-foreground/[.06]" />
                      <Skeleton className="h-3 w-1/2 bg-foreground/[.06]" />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div aria-busy="true">
                <div className="flex h-10 items-center gap-4 border-b px-4">
                  <Skeleton className="size-4 bg-foreground/[.06]" />
                  <Skeleton className="h-3 w-12 bg-foreground/[.06]" />
                </div>
                <ul className="divide-y">
                  {[60, 44, 52, 36, 48, 40].map((w, i) => (
                    <li key={i} className="flex h-12 items-center gap-4 px-4">
                      <Skeleton className="size-4 bg-foreground/[.06]" />
                      <Skeleton className="size-5 bg-foreground/[.06]" />
                      <Skeleton className="h-4 flex-1 bg-foreground/[.06]" style={{ maxWidth: `${w}%` }} />
                      <span className="flex-1" />
                      <Skeleton className="hidden h-3 w-14 bg-foreground/[.06] sm:block" />
                      <Skeleton className="hidden h-3 w-24 bg-foreground/[.06] sm:block" />
                      <span className="size-8" />
                    </li>
                  ))}
                </ul>
              </div>
            )
          ) : !sorted.length ? (
            <div className="flex flex-col items-center gap-2 p-16 text-center">
              <Folder className="mb-2 size-14 text-muted-foreground" strokeWidth={1} />
              <p className="font-medium">{q ? "No results" : EMPTY[view][0]}</p>
              <p className="text-sm text-muted-foreground">{q ? "Try a different name" : EMPTY[view][1]}</p>
            </div>
          ) : grid ? (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
              {sorted.map((it) => (
                <ContextMenu.Root key={it.key}><ContextMenu.Trigger render={<div data-key={it.key} {...dragProps(it)} {...folderDrop(it)}
                  className={`group relative overflow-hidden rounded-xl border bg-card has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary/40 ${band ? "transition-none" : ROW} ${over(it.key) && it.folder ? "border-primary bg-primary/10 shadow-[0_0_0_1.5px_var(--primary)]" : `hover:border-foreground/20 ${selected.has(it.key) ? "border-primary bg-primary/10 shadow-[0_0_0_1px_var(--primary)]" : ""}`} ${dragKeys.includes(it.key) ? "opacity-40" : ""}`} />}>                  <button className="block w-full text-left outline-none" onClick={() => open(it)}>
                    <Thumb item={it} />
                    <div className="flex flex-col gap-1 p-3 pr-12">
                      <span className="flex items-center gap-1.5 text-sm leading-5 font-medium">
                        <span className="truncate">{base(it.key)}</span>
                        {starred.has(it.key) && <Star className="size-3.5 shrink-0 fill-primary text-primary" />}
                      </span>
                      <span className="truncate font-mono text-xs text-muted-foreground">{it.folder ? (it.count ? plural(it.count, "item") : "Empty") : <>{bytes(it.size)}<span className="hidden sm:inline"> · {date(it.modified)}</span></>}</span>
                    </div>
                  </button>
                  <span className={`absolute left-3 top-3 flex size-6 items-center justify-center rounded-md bg-card/90 ${ROW} ${selected.has(it.key) ? "" : "opacity-0 group-hover:opacity-100 focus-within:opacity-100"}`}>{check(it)}</span>
                  <span className="absolute bottom-2 right-2">{menu(it)}</span>
                </ContextMenu.Trigger>{ctx(it)}</ContextMenu.Root>
              ))}
            </div>
          ) : (
            <div>
              <div className="flex h-10 items-center gap-4 border-b px-4">
                <input type="checkbox" className="size-4 accent-primary" aria-label="Select all"
                  checked={sel.length === sorted.length} onChange={(e) => setSelected(e.target.checked ? new Set(sorted.map((i) => i.key)) : new Set())} />
                <span className="size-5" />
                {head("name", "Name", "flex-1")}
                {head("size", "Size", "hidden w-20 justify-end sm:flex")}
                {head("modified", "Modified", "hidden w-28 sm:flex")}
                <span className="size-8" />
              </div>
              <ul className="divide-y">
                {sorted.map((it) => (
                  <ContextMenu.Root key={it.key}><ContextMenu.Trigger render={<li data-key={it.key} {...dragProps(it)} {...folderDrop(it)}
                    className={`flex h-12 items-center gap-4 px-4 has-[button:focus-visible]:bg-foreground/[.05] ${band ? "transition-none" : ROW} ${over(it.key) && it.folder ? "bg-primary/15 shadow-[inset_0_0_0_1.5px_var(--primary)]" : selected.has(it.key) ? "bg-primary/10" : "hover:bg-foreground/[.03]"} ${dragKeys.includes(it.key) ? "opacity-40" : ""}`} />}>                    {check(it)}
                    <Icon item={it} />
                    <button className="flex h-full min-w-0 flex-1 items-center gap-2 text-left text-sm outline-none" onClick={() => open(it)}>
                      <span className={`truncate ${it.folder ? "font-medium" : ""}`}>{base(it.key)}</span>
                      {starred.has(it.key) && <Star className="size-3.5 shrink-0 fill-primary text-primary" />}
                      {!inFolder && parent(it.key) && <span className="hidden truncate font-mono text-xs text-muted-foreground sm:block">{parent(it.key)}</span>}
                    </button>
                    <span className="hidden w-20 text-right font-mono text-xs text-muted-foreground sm:block">{it.folder ? (it.count ? plural(it.count, "item") : "Empty") : bytes(it.size)}</span>
                    <span className="hidden w-28 font-mono text-xs text-muted-foreground sm:block">{date(it.modified)}</span>
                    {menu(it)}
                  </ContextMenu.Trigger>{ctx(it)}</ContextMenu.Root>
                ))}
              </ul>
            </div>
          )}
        </div>
      {band && (
          <div className="pointer-events-none fixed z-40 rounded-md border border-primary/60 bg-primary/10"
            style={{ left: band.x, top: band.y, width: band.w, height: band.h }} />
        )}
      </ContextMenu.Trigger>
      {inFolder && (
        <DropdownMenuContent className="w-auto min-w-52 rounded-xl p-1">
          <DropdownMenuItem className={ITEM} onClick={() => input.current?.click()}><Upload /> Upload files</DropdownMenuItem>
          <DropdownMenuItem className={ITEM} onClick={newFolder}><FolderPlus /> New folder</DropdownMenuItem>
        </DropdownMenuContent>
      )}
      </ContextMenu.Root>
      )}

      {dragging && (
        <div className="pointer-events-none fixed inset-0 z-50 bg-background/85 p-4 animate-in fade-in duration-150 ease-drive">
          <div className={`flex h-full flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed text-center ${inFolder ? "border-primary bg-primary/[.04]" : "border-foreground/20"}`}>
            <span className={`flex size-14 items-center justify-center rounded-full ${inFolder ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>
              <Upload className="size-6" strokeWidth={1.5} />
            </span>
            <p className="text-[28px] leading-8 font-medium tracking-[-0.01em]">{inFolder ? "Drop to upload" : "Uploads go to My Drive"}</p>
            <p className="text-sm text-muted-foreground">
              {inFolder ? `Files will be added to ${parts.length ? parts[parts.length - 1] : "My Drive"}` : "Open a folder in My Drive, then drop your files"}
            </p>
          </div>
        </div>
      )}

      {uploads.length > 0 && (
        <div className="fixed bottom-4 right-4 z-40 w-[calc(100vw-2rem)] max-w-80 overflow-hidden rounded-xl border bg-card shadow-[0_8px_24px_rgb(0_0_0/0.08)] animate-in fade-in slide-in-from-bottom-4 duration-300 ease-drive" role="status">
          <div className="flex h-11 items-center gap-1 pl-4 pr-2">
            <span className="mr-auto text-sm font-medium">
              {active ? `Uploading ${plural(active, "file")}` : failed ? `${plural(failed, "upload")} failed` : `Uploaded ${plural(uploads.length, "file")}`}
            </span>
            <Button variant="ghost" size="icon" className="size-8 text-muted-foreground" aria-label={panelOpen ? "Collapse" : "Expand"} onClick={() => setPanelOpen(!panelOpen)}>
              <ChevronDown className={`transition-transform duration-200 ease-drive ${panelOpen ? "" : "rotate-180"}`} />
            </Button>
            <Button variant="ghost" size="icon" className="size-8 text-muted-foreground" aria-label="Close" disabled={active > 0} onClick={() => setUploads([])}>
              <X />
            </Button>
          </div>
          {panelOpen && (
            <ul className="max-h-60 divide-y overflow-auto border-t">
              {uploads.map((u) => (
                <li key={u.id} className="flex items-center gap-3 px-4 py-2.5 animate-in fade-in slide-in-from-bottom-1 duration-200 ease-drive">
                  <Icon item={{ key: u.name, folder: false, size: 0 }} />
                  <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <span className="truncate text-sm leading-4">{u.name}</span>
                    {u.status === "error" ? (
                      <span className="truncate text-xs text-destructive">{u.error}</span>
                    ) : (
                      <div className="h-1 overflow-hidden rounded-full bg-foreground/8">
                        <div className={`h-full rounded-full bg-primary transition-[width] duration-200 ease-drive ${u.status === "up" && u.pct === 100 ? "animate-pulse" : ""}`} style={{ width: `${u.pct}%` }} />
                      </div>
                    )}
                  </div>
                  <span className="flex w-12 shrink-0 justify-end font-mono text-xs text-muted-foreground">
                    {u.status === "done" ? <Check className="size-4 text-primary animate-in zoom-in-50 duration-200 ease-drive" />
                      : u.status === "error" ? <CircleAlert className="size-4 text-destructive" />
                      : u.pct === 100 ? "Saving" : `${u.pct}%`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {sure && (
        <Dialog open onOpenChange={(o) => !o && setSure(null)}>
          <DialogContent>
            <DialogHeader><DialogTitle>Delete forever</DialogTitle></DialogHeader>
            <p className="text-sm text-muted-foreground">{sure.text}</p>
            <DialogFooter>
              <Button variant="outline" className="h-9" onClick={() => setSure(null)}>Cancel</Button>
              <Button variant="destructive" className="h-9" onClick={() => { sure.run(); setSure(null); }}>Delete</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
      {prompt && <PromptDialog key={prompt.title + prompt.value} p={prompt} onClose={() => setPrompt(null)} />}
      {moving && (
        <MoveDialog keys={moving} onClose={() => setMoving(null)}
          onMove={(dest) => { patch({ action: "move", keys: moving, dest }, "Moved"); setMoving(null); }} />
      )}
      {preview && <PreviewDialog fileKey={preview} onClose={() => setPreview(null)} />}
    </div>
  );
}
