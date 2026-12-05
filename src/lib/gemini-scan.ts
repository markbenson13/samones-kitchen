import type { MarketListRow } from "@/lib/market-list";

// Server-side only (reads GEMINI_API_KEY) — import it from Server Actions,
// never from a client component.
//
// Reads a photo of a handwritten market list with Google's Gemini API
// (Interactions endpoint). Needs GEMINI_API_KEY — a key from Google AI Studio
// (aistudio.google.com), not a Gemini app subscription. GEMINI_MODEL can
// override the model without a code change.
const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/interactions";
const API_REVISION = "2026-05-20";
const DEFAULT_MODEL = "gemini-3.5-flash-lite";

const PROMPT = `This photo shows a handwritten (or printed) market shopping list from a small Filipino kitchen.
List every purchased item with the total price paid for it, in Philippine pesos.
- description: the item as written (Tagalog/English is fine). Keep quantity notes such as "1/2 kg" or "2 pcs" in the description.
- amount: the price as a number, without the peso sign or thousands separators.
Skip headings, dates, and total/subtotal lines. If an item's price can't be read, use 0 for its amount.`;

// Added when the trip has a menu, so each ingredient can be matched to the
// dish(es) it was bought for — or to Expenses for things that aren't
// ingredients of those dishes.
function dishInstructions(dishNames: string[], expenseDesserts: string[]) {
  const desserts = expenseDesserts.length
    ? ` and ingredients for desserts sold from stock (${expenseDesserts.map((n) => JSON.stringify(n)).join(", ")})`
    : "";
  return `
- dishes: the dish(es) the item was bought for — the dishes being cooked over the next few days. Use these names exactly: ${dishNames
    .map((name) => JSON.stringify(name))
    .join(", ")}.
  List every one of those dishes it's used in (e.g. onion or garlic used in three dishes -> all three names).
  Use ["Expenses"] for purchases that aren't ingredients of those dishes: rice, utensils, containers${desserts}.
  Use [] if you can't tell.`;
}

const RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        properties: {
          description: { type: "string" },
          amount: { type: "number" },
          dishes: { type: "array", items: { type: "string" } },
        },
        required: ["description", "amount"],
      },
    },
  },
  required: ["items"],
};

export function isGeminiScanEnabled() {
  return !!process.env.GEMINI_API_KEY;
}

type InteractionResponse = {
  steps?: { type?: string; content?: { type?: string; text?: string }[] }[];
  error?: { message?: string };
};

// Returns rows with `guessedDishes`: the dish NAMES Gemini picked (from
// dishNames, or ["Expenses"]) — the caller maps names to FoodItem ids.
export async function scanMarketListPhoto(
  image: Uint8Array,
  mimeType: string,
  dishNames: string[] = [],
  expenseDesserts: string[] = []
): Promise<(MarketListRow & { guessedDishes?: string[] })[]> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("Scanning isn't set up — GEMINI_API_KEY is missing.");

  const requestBody = JSON.stringify({
    model: process.env.GEMINI_MODEL || DEFAULT_MODEL,
    input: [
      { type: "text", text: dishNames.length > 0 ? PROMPT + dishInstructions(dishNames, expenseDesserts) : PROMPT },
      { type: "image", data: Buffer.from(image).toString("base64"), mime_type: mimeType },
    ],
    response_format: { type: "text", mime_type: "application/json", schema: RESPONSE_SCHEMA },
  });

  let res: Response;
  // One automatic retry when Gemini is momentarily overloaded (503).
  for (let attempt = 1; ; attempt++) {
    try {
      res = await fetch(ENDPOINT, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-goog-api-key": key,
          "Api-Revision": API_REVISION,
        },
        body: requestBody,
        signal: AbortSignal.timeout(45_000),
      });
    } catch (err) {
      if (err instanceof Error && err.name === "TimeoutError") {
        throw new Error("Reading the list took too long — try again, or use Paste list.");
      }
      throw new Error("Couldn't reach Gemini — check your connection and try again.");
    }
    if (res.status !== 503 || attempt === 2) break;
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }

  const body = (await res.json().catch(() => ({}))) as InteractionResponse;
  if (!res.ok) {
    // 429 = the free tier's per-minute/per-day limit.
    if (res.status === 429) {
      throw new Error("Gemini's free limit is used up for now — try again later, or use Paste list.");
    }
    if (res.status === 503) {
      throw new Error("Gemini is busy right now — try again in a minute, or use Paste list.");
    }
    console.error("Gemini scan failed", res.status, body.error?.message);
    throw new Error(`Gemini couldn't read the list (error ${res.status}).`);
  }

  const text = body.steps
    ?.filter((step) => step.type === "model_output")
    .flatMap((step) => step.content ?? [])
    .find((part) => part.type === "text")?.text;
  if (!text) throw new Error("Gemini returned no answer — try a clearer photo.");

  let parsed: { items?: { description?: unknown; amount?: unknown; dishes?: unknown }[] };
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("Gemini's answer wasn't readable — try again.");
  }

  return (parsed.items ?? []).flatMap((item) => {
    const description = typeof item.description === "string" ? item.description.trim() : "";
    if (!description) return [];
    const amount = Number(item.amount);
    // 0 means "couldn't read the price": leave it blank for the admin to fill.
    return [
      {
        description,
        amount: Number.isFinite(amount) && amount > 0 ? String(amount) : "",
        guessedDishes: Array.isArray(item.dishes)
          ? item.dishes.filter((d): d is string => typeof d === "string" && d.trim() !== "")
          : [],
      },
    ];
  });
}
