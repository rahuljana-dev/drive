"use client";

import { useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export type Profile = { name: string; photo: string | null };

export function Avatar({ profile, className }: { profile: Profile; className: string }) {
  return profile.photo ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={`/api/profile?photo=1&v=${profile.photo}`} alt="" className={`${className} shrink-0 rounded-full object-cover`} />
  ) : (
    <span className={`${className} grid shrink-0 place-items-center rounded-full bg-primary/15 font-medium text-primary`}>
      {(profile.name || "A").slice(0, 1).toUpperCase()}
    </span>
  );
}

// Center-crop to a 256px square JPEG so the upload is small.
async function shrink(file: File) {
  const bmp = await createImageBitmap(file);
  const side = Math.min(bmp.width, bmp.height);
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  c.getContext("2d")!.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, 256, 256);
  return new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("Could not read the image"))), "image/jpeg", 0.88));
}

export function ProfileForm({ profile, reload }: { profile: Profile; reload: () => Promise<void> }) {
  const [name, setName] = useState(profile.name);
  const [busy, setBusy] = useState<"" | "name" | "photo">("");
  const input = useRef<HTMLInputElement>(null);

  const run = async (kind: "name" | "photo", job: () => Promise<Response>, done: string) => {
    setBusy(kind);
    try {
      const r = await job();
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? "Something went wrong");
      await reload();
      toast.success(done);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Something went wrong");
    }
    setBusy("");
  };

  const pick = (f?: File) => f && run("photo", async () => {
    const fd = new FormData();
    fd.set("photo", new File([await shrink(f)], "photo.jpg", { type: "image/jpeg" }));
    return fetch("/api/profile", { method: "POST", body: fd });
  }, "Photo updated");

  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-8 p-4 pt-10 pb-16 sm:p-8 sm:pt-16 sm:pb-24">
      <h1 className="text-2xl leading-8 font-medium tracking-[-0.01em]">Profile</h1>

      <section className="flex items-center gap-5">
        <Avatar profile={profile} className="size-20 text-2xl" />
        <div className="flex flex-col gap-2">
          <div className="flex gap-2">
            <Button variant="outline" disabled={!!busy} onClick={() => input.current?.click()}>
              {busy === "photo" && <Loader2 className="animate-spin" />}Change photo
            </Button>
            {profile.photo && (
              <Button variant="ghost" disabled={!!busy} onClick={() => run("photo", () => fetch("/api/profile", { method: "DELETE" }), "Photo removed")}>Remove</Button>
            )}
          </div>
          <p className="text-xs text-muted-foreground">Any image. It is cropped to a square.</p>
        </div>
        <input ref={input} type="file" accept="image/*" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
      </section>

      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          run("name", () => fetch("/api/profile", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name }) }), "Name updated");
        }}
      >
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Name
          <Input className="h-10" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} required />
        </label>
        <Button type="submit" className="self-start" disabled={!!busy || !name.trim() || name.trim() === profile.name}>
          {busy === "name" && <Loader2 className="animate-spin" />}Save
        </Button>
      </form>
    </main>
  );
}
