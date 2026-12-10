"use client";

import { useState } from "react";
import { Loader2, LogOut } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { authClient } from "@/lib/auth/client";

export function ProfileForm() {
  const { data, isPending } = authClient.useSession();
  const user = data?.user;
  const [name, setName] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const value = name ?? user?.name ?? "";
  const [pw, setPw] = useState({ current: "", next: "" });
  const [changing, setChanging] = useState(false);
  const joined = user?.createdAt ? new Date(user.createdAt).toLocaleDateString(undefined, { dateStyle: "long" }) : "";

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await authClient.updateUser({ name: value.trim() });
      toast.success("Profile updated");
      setName(null);
    } catch {
      toast.error("Could not update your profile");
    }
    setSaving(false);
  }

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    setChanging(true);
    try {
      await authClient.changePassword({ currentPassword: pw.current, newPassword: pw.next, revokeOtherSessions: true });
      toast.success("Password changed");
      setPw({ current: "", next: "" });
    } catch {
      toast.error("Could not change the password. Check your current password.");
    }
    setChanging(false);
  }

  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-8 p-4 pt-10 pb-16 sm:p-8 sm:pt-16 sm:pb-24">
      <div className="flex items-center gap-4">
        <span className="grid size-16 place-items-center rounded-full bg-primary/15 text-2xl font-medium text-primary">
          {(user?.name || user?.email || "").slice(0, 1).toUpperCase()}
        </span>
        <div className="min-w-0">
          <h1 className="truncate text-[28px] leading-8 font-medium tracking-[-0.01em]">{isPending ? "\u00a0" : user?.name}</h1>
          <p className="truncate text-sm text-muted-foreground">{user?.email}</p>
        </div>
      </div>
      <form onSubmit={save} className="flex flex-col gap-5 border-t pt-8">
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Name
          <Input className="h-10" value={value} onChange={(e) => setName(e.target.value)} required />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Email
          <Input className="h-10" value={user?.email ?? ""} disabled readOnly />
        </label>
        {joined && <p className="text-sm text-muted-foreground">Member since {joined}</p>}
        <Button type="submit" className="h-10 self-start" disabled={saving || !user || value.trim() === user.name}>
          {saving && <Loader2 className="animate-spin" />} Save changes
        </Button>
      </form>
      <form onSubmit={changePassword} className="flex flex-col gap-5 border-t pt-8">
        <h2 className="text-lg font-medium">Change password</h2>
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Current password
          <Input className="h-10" type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} required />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          New password
          <Input className="h-10" type="password" autoComplete="new-password" minLength={8} placeholder="At least 8 characters" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} required />
        </label>
        <Button type="submit" variant="outline" className="h-10 self-start" disabled={changing}>
          {changing && <Loader2 className="animate-spin" />} Change password
        </Button>
      </form>
      <div className="border-t pt-8">
        <Button variant="outline" className="h-10" onClick={async () => { await authClient.signOut(); location.href = "/sign-in"; }}>
          <LogOut /> Sign out
        </Button>
      </div>
    </main>
  );
}
