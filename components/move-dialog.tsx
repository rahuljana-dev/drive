"use client";

import { useEffect, useState } from "react";
import { ArrowLeft, Folder } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export function MoveDialog({ keys, onClose, onMove }: {
  keys: string[];
  onClose: () => void;
  onMove: (dest: string) => void;
}) {
  const [path, setPath] = useState("");
  const [folders, setFolders] = useState<string[]>([]);

  useEffect(() => {
    fetch(`/api/files?prefix=${encodeURIComponent(path)}`)
      .then((r) => r.json())
      .then((j) => setFolders(j.folders ?? []));
  }, [path]);

  const up = path.split("/").filter(Boolean).slice(0, -1).join("/");
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Move {keys.length} item(s) to…</DialogTitle></DialogHeader>
        <div className="flex items-center gap-2 text-sm">
          <Button variant="ghost" size="icon" disabled={!path} aria-label="Up" onClick={() => setPath(up && up + "/")}>
            <ArrowLeft />
          </Button>
          <span className="truncate">/{path}</span>
        </div>
        <ul className="max-h-60 divide-y overflow-auto rounded-md border">
          {folders.filter((f) => !keys.includes(f)).map((f) => (
            <li key={f}>
              <button className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-muted" onClick={() => setPath(f)}>
                <Folder className="size-5 text-muted-foreground" strokeWidth={1.5} /> {f.split("/").filter(Boolean).pop()}
              </button>
            </li>
          ))}
          {!folders.length && <li className="p-3 text-sm text-muted-foreground">No subfolders</li>}
        </ul>
        <DialogFooter><Button onClick={() => onMove(path)}>Move here</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
