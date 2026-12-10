"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { CircleAlert, Eye, EyeOff, FileText, Film, Folder, Image as ImageIcon, Check, Loader2, Music } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { signIn, signUp } from "@/app/sign-in/actions";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5 text-sm font-medium">
      {label}
      {children}
    </label>
  );
}

const FILES: [typeof FileText, string, string][] = [
  [FileText, "Quarterly report.pdf", "2.4 MB"], [ImageIcon, "Team photo.png", "812 KB"],
  [Film, "Product demo.mp4", "48 MB"], [Music, "Voice note.m4a", "1.1 MB"],
];

// Static, decorative mock of the app: folder cards, a file list and a finished-upload toast.
function Preview() {
  return (
    <div aria-hidden className="relative -mr-12 flex flex-col gap-4 rounded-tl-xl border-t border-l bg-background p-5">
      <div className="grid grid-cols-4 gap-3">
        <div className="col-span-2 overflow-hidden rounded-lg border bg-card">
          <div className="grid h-24 grid-cols-3 gap-1.5 bg-muted/60 p-2">
            <div className="rounded bg-primary/70" />
            <div className="rounded bg-foreground/20" />
            <div className="rounded bg-foreground/10" />
          </div>
          <div className="px-2.5 py-2"><p className="text-xs font-medium">Images</p><p className="text-[11px] text-muted-foreground">8 items</p></div>
        </div>
        {([["Documents", "13 items"], ["Media", "9 items"]] as const).map(([n, c]) => (
          <div key={n} className="overflow-hidden rounded-lg border bg-card">
            <div className="grid h-24 place-items-center bg-muted/60"><Folder className="size-6 text-muted-foreground" strokeWidth={1.25} /></div>
            <div className="px-2.5 py-2"><p className="truncate text-xs font-medium">{n}</p><p className="text-[11px] text-muted-foreground">{c}</p></div>
          </div>
        ))}
      </div>
      <ul className="overflow-hidden rounded-lg border bg-card">
        {FILES.map(([Icon, n, sz]) => (
          <li key={n} className="flex items-center gap-3 border-b px-3 py-2.5 last:border-b-0">
            <Icon className="size-4 text-primary" strokeWidth={1.5} />
            <span className="flex-1 truncate text-xs">{n}</span>
            <span className="font-mono text-[11px] text-muted-foreground">{sz}</span>
          </li>
        ))}
      </ul>
      <div className="flex items-center gap-2.5 self-end rounded-lg border bg-card px-3 py-2 text-xs shadow-[0_8px_24px_rgb(0_0_0/0.12)]">
        <span className="grid size-5 place-items-center rounded-full bg-primary text-primary-foreground"><Check className="size-3" strokeWidth={2.5} /></span>
        4 files uploaded
      </div>
    </div>
  );
}

export function AuthForm({ mode }: { mode: "sign-in" | "sign-up" }) {
  const up = mode === "sign-up";
  const [state, action, pending] = useActionState(up ? signUp : signIn, null);
  const [show, setShow] = useState(false);
  return (
    <main className="grid min-h-screen lg:grid-cols-2">
      <div className="flex flex-col items-center justify-center gap-6 p-6">
      <div className="flex w-full max-w-sm items-center gap-2 lg:hidden">
        <Folder className="size-7 text-primary" strokeWidth={1.5} />
        <span className="text-xl font-medium">Drive</span>
      </div>
      <form action={action} className="flex w-full max-w-sm flex-col gap-5">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl leading-8 font-medium tracking-[-0.01em]">{up ? "Create your Drive" : "Sign in to Drive"}</h1>
          <p className="text-sm text-muted-foreground">{up ? "A name, an email and a password." : "Open your files."}</p>
        </div>
        {state?.error && (
          <div role="alert" className="flex items-start gap-2 text-sm text-destructive">
            <CircleAlert className="mt-0.5 size-4 shrink-0" strokeWidth={1.5} />
            {state.error}
          </div>
        )}
        {up && <Field label="Name"><Input className="h-10" name="name" placeholder="Your name" autoComplete="name" autoFocus required /></Field>}
        <Field label="Email">
          <Input className="h-10" name="email" type="email" placeholder="you@example.com" autoComplete="email" defaultValue={state?.email} autoFocus={!up} required />
        </Field>
        <Field label="Password">
          <div className="relative">
            <Input className="h-10 pr-10" name="password" type={show ? "text" : "password"} placeholder={up ? "At least 8 characters" : "Your password"}
              minLength={8} autoComplete={up ? "new-password" : "current-password"} required />
            <button type="button" aria-label={show ? "Hide password" : "Show password"} onClick={() => setShow((s) => !s)}
              className="absolute top-1/2 right-2 grid size-6 -translate-y-1/2 place-items-center rounded text-muted-foreground hover:text-foreground">
              {show ? <EyeOff className="size-4" strokeWidth={1.5} /> : <Eye className="size-4" strokeWidth={1.5} />}
            </button>
          </div>
        </Field>
        <Button type="submit" className="h-10" disabled={pending}>
          {pending && <Loader2 className="animate-spin" />}
          {pending ? (up ? "Creating account…" : "Signing in…") : up ? "Create account" : "Sign in"}
        </Button>
      </form>
      <p className="w-full max-w-sm text-sm text-muted-foreground">
        {up ? "Already have an account? " : "New here? "}
        <Link href={up ? "/sign-in" : "/sign-up"} className="font-medium text-foreground underline-offset-4 hover:underline">{up ? "Sign in" : "Create an account"}</Link>
      </p>
      </div>
      <aside className="hidden flex-col justify-between gap-10 overflow-hidden border-l bg-sidebar p-12 pb-0 lg:flex">
        <div className="flex items-center gap-2">
          <Folder className="size-7 text-primary" strokeWidth={1.5} />
          <span className="text-xl font-medium">Drive</span>
        </div>
        <div className="flex max-w-md flex-col gap-3">
          <h2 className="text-4xl leading-tight font-medium tracking-[-0.02em]">Your files, on your own storage.</h2>
          <p className="text-muted-foreground">Drive keeps everything in your Backblaze B2 bucket. Organise it in folders, preview it in the browser, share a link.</p>
        </div>
        <Preview />
      </aside>
    </main>
  );
}
