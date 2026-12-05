import { notFound } from "next/navigation";
import { importFromProduction, previewImport } from "@/app/actions/dev-tools";
import { ImportProductionData } from "./import-production-data";

// Local development only: under `next build` / Vercel this page doesn't
// exist (404), and its actions refuse to run (see src/lib/dev-import.ts).
export default function DevToolsPage() {
  if (process.env.NODE_ENV !== "development") notFound();

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold text-brand-brown">Dev tools</h1>
        <p className="mt-1 text-sm text-brand-brown-light">
          Only available when running locally with <code>npm run dev</code> — this page doesn&apos;t
          exist in production.
        </p>
      </div>

      <ImportProductionData previewAction={previewImport} importAction={importFromProduction} />
    </div>
  );
}
