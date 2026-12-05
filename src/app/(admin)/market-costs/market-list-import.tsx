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
  onRows,
}: {
  scanEnabled: boolean;
  scanAction: (formData: FormData) => Promise<MarketListRow[]>;
  onRows: (rows: MarketListRow[]) => void;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [scanning, setScanning] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const toast = useToast();

  async function handlePhoto(file: File) {
    setScanning(true);
    let rows: MarketListRow[] = [];
    await withToast(
      toast,
      async () => {
        const formData = new FormData();
        formData.set("photo", await shrinkPhoto(file), "list.jpg");
        rows = await scanAction(formData);
        if (rows.length === 0) {
          throw new Error("No items found in that photo — try a clearer, closer shot.");
        }
      },
      "List read — check the items and prices before adding."
    );
    if (rows.length > 0) onRows(rows);
    setScanning(false);
  }

  function handlePaste() {
    const rows = parseMarketList(pasteText);
    if (rows.length === 0) {
      toast.error("Nothing to add — paste one item per line, like “kamatis 120”.");
      return;
    }
    onRows(rows);
    setPasteText("");
    setPasteOpen(false);
    const missing = rows.filter((r) => !r.amount).length;
    toast.success(
      missing
        ? `${rows.length} items added — ${missing} need a price.`
        : `${rows.length} items added — check them before adding.`
    );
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
