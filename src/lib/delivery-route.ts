// Delivery run order: buildings in the order they're walked (Amina, Soraya,
// then Prisma's Kiran, Astra, Celeste, then Lumiere), and within a building
// the highest floor first, going down.
//
// Customer names are "<building code>-<unit>" (see building-codes.ts):
// "AA-4312A" = Amina unit 4312A = 43rd floor.

// Building codes in walking order. Any other code goes after these.
const BUILDING_ROUTE = ["AA", "AS", "PK", "PA", "PC", "LL"];

// Floor from a unit: "4312A" -> 43, "1603" -> 16, "408" -> 4. Penthouses
// ("PH19") count as above every numbered floor; units with no floor number
// ("Lobby", "PMO") come last in their building.
const PENTHOUSE_BASE = 1000;

export function parseUnit(customerName: string) {
  const dash = customerName.indexOf("-");
  const code = (dash === -1 ? customerName : customerName.slice(0, dash)).trim().toUpperCase();
  const unit = dash === -1 ? "" : customerName.slice(dash + 1).trim();

  let floor: number | null = null;
  const penthouse = unit.match(/^PH\s*(\d*)/i);
  const digits = unit.match(/^(\d+)/);
  if (penthouse) {
    floor = PENTHOUSE_BASE + (Number(penthouse[1]) || 0);
  } else if (digits) {
    // Last two digits are the unit on the floor; what's before is the floor.
    floor = digits[1].length >= 3 ? Number(digits[1].slice(0, -2)) : 0;
  }
  return { code, unit, floor };
}

function buildingRank(code: string) {
  const index = BUILDING_ROUTE.indexOf(code);
  return index === -1 ? BUILDING_ROUTE.length : index;
}

export function compareRoute(a: string, b: string) {
  const unitA = parseUnit(a);
  const unitB = parseUnit(b);
  const byBuilding = buildingRank(unitA.code) - buildingRank(unitB.code);
  if (byBuilding !== 0) return byBuilding;
  if (unitA.code !== unitB.code) return unitA.code.localeCompare(unitB.code);
  // Higher floor first; no floor number last.
  const floorA = unitA.floor ?? -1;
  const floorB = unitB.floor ?? -1;
  if (floorA !== floorB) return floorB - floorA;
  return unitA.unit.localeCompare(unitB.unit, undefined, { numeric: true });
}

// ---- Status changes ----
//
// Updates made at the door (possibly offline, synced later) only ever move an
// order forward — an older change arriving late never undoes a newer one.
// Going backwards needs an explicit undo.

export const DELIVERY_STEPS = ["Pending", "For dispatch", "Delivered"] as const;
export const PAYMENT_STEPS = ["Unpaid", "Paid"] as const;

export function isForward(steps: readonly string[], from: string, to: string) {
  return steps.indexOf(to) >= steps.indexOf(from);
}
