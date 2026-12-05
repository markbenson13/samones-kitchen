"use client";

import { useState } from "react";
import { ConfirmSubmitButton } from "@/components/confirm-submit-button";
import { SubmitButton } from "@/components/submit-button";
import { useToast, withToast } from "@/components/toast";
import type { ImportPreview } from "@/lib/dev-import";

export function ImportProductionData({
  previewAction,
  importAction,
}: {
  previewAction: () => Promise<ImportPreview>;
  importAction: (includeUsers: boolean) => Promise<Record<string, number>>;
}) {
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [includeUsers, setIncludeUsers] = useState(false);
  const toast = useToast();

  async function loadPreview() {
    await withToast(toast, async () => {
      setPreview(await previewAction());
    });
  }

  return (
    <section className="max-w-2xl rounded-xl border border-brand-tan bg-white p-6 shadow-sm">
      <h2 className="text-sm font-medium text-brand-brown">Import production data</h2>
      <p className="mt-1 text-xs text-brand-brown-light">
        Replaces the data in your <strong>dev</strong> database with a copy of production&apos;s
        orders, sales, market costs, expenses, savings, food items, menus and inventory. Production
        is only read, never changed. If anything fails, your dev data stays as it was.
      </p>

      <form suppressHydrationWarning action={loadPreview} className="mt-4">
        <SubmitButton
          pendingText="Checking…"
          className="rounded-md border border-brand-tan px-4 py-2 text-sm font-medium text-brand-brown hover:bg-brand-cream"
        >
          {preview ? "Refresh counts" : "1. Check what will be copied"}
        </SubmitButton>
      </form>

      {preview && (
        <>
          <p className="mt-4 text-xs text-brand-brown-light">
            From <code>{preview.source}</code> (production) → into <code>{preview.target}</code>{" "}
            (dev)
          </p>
          <table className="mt-2 w-full text-left text-sm">
            <thead className="text-xs uppercase text-brand-brown-light">
              <tr className="border-b border-brand-tan">
                <th className="py-1.5 pr-4 font-medium">Table</th>
                <th className="py-1.5 pr-4 text-right font-medium">Production</th>
                <th className="py-1.5 text-right font-medium">Dev now</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-tan/60">
              {preview.tables.map((row) => {
                const skipped = row.table === "User" && !includeUsers;
                return (
                  <tr key={row.table} className={skipped ? "text-brand-brown-light" : ""}>
                    <td className="py-1.5 pr-4">
                      {row.table}
                      {skipped && <span className="ml-2 text-xs">(kept as is)</span>}
                    </td>
                    <td className="py-1.5 pr-4 text-right">{row.production.toLocaleString()}</td>
                    <td className="py-1.5 text-right">{row.dev.toLocaleString()}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          <label className="mt-4 flex items-start gap-2 text-sm text-brand-brown">
            <input
              type="checkbox"
              checked={includeUsers}
              onChange={(e) => setIncludeUsers(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-brand-tan text-brand-red focus:ring-brand-red"
            />
            <span>
              Also copy users
              <span className="block text-xs text-brand-brown-light">
                Off: your dev logins stay as they are. On: dev gets production&apos;s accounts and
                passwords, and your current dev-only logins are removed.
              </span>
            </span>
          </label>

          <form
            suppressHydrationWarning
            action={async () => {
              let copied: Record<string, number> = {};
              const ok = await withToast(toast, async () => {
                copied = await importAction(includeUsers);
              });
              if (ok) {
                const total = Object.values(copied).reduce((sum, n) => sum + n, 0);
                toast.success(`Imported ${total.toLocaleString()} rows from production.`);
                await loadPreview();
              }
            }}
            className="mt-4"
          >
            <ConfirmSubmitButton
              pendingText="Importing…"
              confirmTitle="Replace dev data with production?"
              confirmMessage={`Everything in the dev database${
                includeUsers ? ", including users," : " (except users)"
              } will be replaced with production's data. This can't be undone — production itself is not changed.`}
              confirmLabel="Replace dev data"
              danger
              className="rounded-md bg-brand-red px-4 py-2 text-sm font-medium text-white hover:bg-brand-red-dark"
            >
              2. Import into dev
            </ConfirmSubmitButton>
          </form>
        </>
      )}
    </section>
  );
}
