import type { Metadata } from "next";

export const instant = false; // the shared layout renders the app, this page is only a URL

export async function generateMetadata({ params }: PageProps<"/folder/[...path]">): Promise<Metadata> {
  const { path } = await params;
  return { title: decodeURIComponent(path[path.length - 1]) };
}

export default function Page() {
  return null;
}
