"use client";

import { useEffect, useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { kind } from "@/lib/file-types";

export function PreviewDialog({ fileKey, onClose }: { fileKey: string; onClose: () => void }) {
  const name = fileKey.split("/").pop()!;
  const k = kind(name);
  const q = encodeURIComponent(fileKey);
  const src = `/api/download?key=${q}&inline=1`;
  const [text, setText] = useState("");
  const [ready, setReady] = useState(!k); // false while the file is still loading
  const [failed, setFailed] = useState(false);
  const done = () => setReady(true);
  const fail = () => { setFailed(true); setReady(true); };
  const hide = ready ? "" : "invisible";

  useEffect(() => {
    if (k === "text") fetch(`/api/download?key=${q}&text=1`).then((r) => r.text()).then(setText).catch(() => setFailed(true)).finally(() => setReady(true));
  }, [k, q]);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-4xl">
        <DialogHeader><DialogTitle className="truncate pr-6">{name}</DialogTitle></DialogHeader>
        <div className="relative flex max-h-[70vh] min-h-40 items-center justify-center overflow-auto">
          {!ready && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-sm text-muted-foreground" role="status">
              <Loader2 className="size-6 animate-spin" strokeWidth={1.5} />
              Loading preview…
            </div>
          )}
          {failed && <p className="text-sm text-muted-foreground">Could not load this file.</p>}
          {!failed && k === "image" && <img src={src} alt={name} onLoad={done} onError={fail} className={`max-h-[70vh] object-contain ${hide}`} />}
          {!failed && k === "video" && <video src={src} controls onLoadedData={done} onError={fail} className={`max-h-[70vh] w-full ${hide}`} />}
          {!failed && k === "audio" && <audio src={src} controls onLoadedMetadata={done} onError={fail} className={hide} />}
          {!failed && k === "pdf" && <iframe src={src} title={name} onLoad={done} className={`h-[70vh] w-full ${hide}`} />}
          {!failed && k === "text" && <pre className={`w-full self-start whitespace-pre-wrap font-mono text-[13px] leading-5 ${hide}`}>{text}</pre>}
          {!k && <p className="text-sm text-muted-foreground">No preview available for this file type.</p>}
        </div>
        <DialogFooter>
          <Button nativeButton={false} onClick={() => toast.success("Downloading", { description: "Your browser will save it shortly" })} render={<a href={`/api/download?key=${q}`} />}><Download /> Download</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
