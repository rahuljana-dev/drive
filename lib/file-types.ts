const MIME: Record<string, string> = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp",
  svg: "image/svg+xml", avif: "image/avif", pdf: "application/pdf",
  mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime",
  mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg", m4a: "audio/mp4",
};
const TEXT = new Set("txt md json csv log js ts tsx jsx css html xml yml yaml py sh c cpp java go rs sql ini toml".split(" "));

export const mime = (name: string) => MIME[name.includes(".") ? name.split(".").pop()!.toLowerCase() : ""];

export function kind(name: string): "image" | "video" | "audio" | "pdf" | "text" | null {
  const m = mime(name);
  if (m) return m === "application/pdf" ? "pdf" : (m.split("/")[0] as "image" | "video" | "audio");
  return TEXT.has(name.split(".").pop()!.toLowerCase()) && name.includes(".") ? "text" : null;
}
