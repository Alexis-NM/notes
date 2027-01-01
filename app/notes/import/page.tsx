import type { Metadata } from "next";
import { ImportView } from "@/components/workspace/notion/ImportView";

export const metadata: Metadata = { title: "Importer" };

export default function ImportPage() {
  return <ImportView />;
}
