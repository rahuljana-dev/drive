import { Suspense } from "react";
import { Drive } from "@/components/drive";

// One persistent shell; each page only decides the URL (/, /recent, /starred, /trash, /folder/...).
export default function DriveLayout() {
  return (
    <Suspense>
      <Drive />
    </Suspense>
  );
}
