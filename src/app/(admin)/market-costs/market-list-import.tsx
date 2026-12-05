"use client";

import { useRef, useState } from "react";
import { Camera, ClipboardPaste } from "lucide-react";
import { parseMarketList, type MarketListRow } from "@/lib/market-list";
import { useToast, withToast } from "@/components/toast";
import { Spinner } from "@/components/spinner";

// Longest edge sent to Gemini. Plenty for reading a handwritten list, keeps
// the upload well under the Server Action body limit, and keeps each scan's
// token count (Gemini bills images per 768px tile) low.
const MAX_EDGE = 1600;

async function shrinkPhoto(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Could not read that photo"))),
      "image/jpeg",
      0.85
    )
  );
}

// "Scan list" (photo -> Gemini) and "Paste list" (text -> rows) for the
// Market Costs add form. Either way the rows only fill the form; nothing is
// saved until the admin checks them and presses Add.
export function MarketListImport({
  scanEnabled,
  scanAction,
  dates,
  onRows,
}: {
  scanEnabled: boolean;
  scanAction: (formData: FormData) => Promise<MarketListRow[]>;
  // The days this market trip buys for — the scan uses their menus to guess
  // each item's dish.
  dates: string[];
  // Adds the rows to the form, skipping items already there; returns how
  // many were added vs skipped as duplicates.
  onRows: (rows: MarketListRow[]) => { added: number; skipped: number };
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [scanning, setScanning] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const toast = useToast();

  // One toast for both scan and paste: how many rows were added, how many
  // were skipped as already in the list, and how many still need a price.
  function addAndReport(rows: MarketListRow[]) {
    const { added, skipped } = onRows(rows);
    const parts = [`${added} item${added === 1 ? "" : "s"} added`];
    if (skipped) parts.push(`${skipped} already in the list, skipped`);
    const missing = rows.filter((row) => !row.amount).length;
    if (added && missing) parts.push(`${missing} need${missing === 1 ? "s" : ""} a price`);
    const message = `${parts.join(" · ")}.${added ? " Check them before adding." : ""}`;
    if (added) toast.success(message);
    else toast.error(message);
  }

  async function handlePhoto(file: File) {
    setScanning(true);
    let rows: MarketListRow[] = [];
    await withToast(toast, async () => {
      const formData = new FormData();
      formData.set("photo", await shrinkPhoto(file), "list.jpg");
      for (const date of dates) formData.append("dates", date);
      rows = await scanAction(formData);
      if (rows.length === 0) {
        throw new Error("No items found in that photo — try a clearer, closer shot.");
      }
    });
    if (rows.length > 0) addAndReport(rows);
    setScanning(false);
  }

  function handlePaste() {
    const rows = parseMarketList(pasteText);
    if (rows.length === 0) {
      toast.error("Nothing to add — paste one item per line, like “kamatis 120”.");
      return;
    }
    addAndReport(rows);
    setPasteText("");
    setPasteOpen(false);
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {scanEnabled && (
          <>
            <input
              ref={fileInput}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void handlePhoto(file);
              }}
            />
            <button
              type="button"
              disabled={scanning}
              onClick={() => fileInput.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-md border border-brand-tan px-3 py-2 text-sm font-medium text-brand-brown hover:bg-brand-cream disabled:opacity-60"
            >
              {scanning ? <Spinner className="h-4 w-4" /> : <Camera className="h-4 w-4" />}
              {scanning ? "Reading list…" : "Scan list"}
            </button>
          </>
        )}
        <button
          type="button"
          onClick={() => setPasteOpen((open) => !open)}
          aria-expanded={pasteOpen}
          className="inline-flex items-center gap-1.5 rounded-md border border-brand-tan px-3 py-2 text-sm font-medium text-brand-brown hover:bg-brand-cream"
        >
          <ClipboardPaste className="h-4 w-4" />
          Paste list
        </button>
        <span className="text-xs text-brand-brown-light">
          {scanEnabled
            ? "Take a photo of your market list, or paste it as text."
            : "Paste your market list as text — one item per line."}
        </span>
      </div>

      {pasteOpen && (
        <div className="space-y-2 rounded-md border border-brand-tan bg-brand-cream/40 p-3">
          <label className="block text-xs font-medium text-brand-brown-light" htmlFor="market-list-paste">
            One item per line, price last (e.g. “kamatis 120”). Copy it from a photo with Google Lens
            or iPhone Live Text, or dictate it with your keyboard’s microphone.
          </label>
          <textarea
            id="market-list-paste"
            rows={6}
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            placeholder={"kamatis 120\nliempo 450\nsitaw 135"}
            className="w-full rounded-md border border-brand-tan px-3 py-2 text-sm"
          />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handlePaste}
              className="rounded-md bg-brand-red px-3 py-2 text-xs font-medium text-white hover:bg-brand-red-dark"
            >
              Fill rows
            </button>
            <button
              type="button"
              onClick={() => setPasteOpen(false)}
              className="rounded-md border border-brand-tan px-3 py-2 text-xs font-medium text-brand-brown hover:bg-brand-cream"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
