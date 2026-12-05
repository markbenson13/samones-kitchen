"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import {
  assertDevOnly,
  importProductionData,
  previewProductionImport,
  type ImportPreview,
} from "@/lib/dev-import";

// Dev tools are local-development only: every action re-checks that, so
// even a hand-crafted request to a production deployment is refused.
async function requireDevAdmin() {
  assertDevOnly();
  const session = await auth();
  if (!session) throw new Error("Unauthorized");
}

export async function previewImport(): Promise<ImportPreview> {
  await requireDevAdmin();
  return previewProductionImport();
}

export async function importFromProduction(includeUsers: boolean) {
  await requireDevAdmin();
  const copied = await importProductionData({ includeUsers });
  revalidatePath("/", "layout");
  return copied;
}
