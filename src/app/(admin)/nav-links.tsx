"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import {
  LayoutDashboard,
  ClipboardList,
  UtensilsCrossed,
  ShoppingBasket,
  Receipt,
  Wallet,
  Package,
  PiggyBank,
  Wrench,
  Truck,
  Lightbulb,
} from "lucide-react";

type NavItem = { href: string; label: string; icon: LucideIcon };

// Ordered by how the kitchen works: Dashboard always first, then the pages
// used every day, then money, then setup that rarely changes.
const NAV_GROUPS: { label: string | null; links: NavItem[] }[] = [
  { label: null, links: [{ href: "/dashboard", label: "Dashboard", icon: LayoutDashboard }] },
  {
    label: "Daily",
    links: [
      { href: "/orders", label: "Orders", icon: ClipboardList },
      { href: "/deliveries", label: "Delivery run", icon: Truck },
      { href: "/market-costs", label: "Market Costs", icon: ShoppingBasket },
      { href: "/sales", label: "Sales", icon: Receipt },
      { href: "/inventory", label: "Inventory", icon: Package },
      { href: "/insights", label: "Insights", icon: Lightbulb },
    ],
  },
  {
    label: "Money",
    links: [
      { href: "/expenses", label: "Expenses", icon: Wallet },
      { href: "/savings", label: "Savings", icon: PiggyBank },
    ],
  },
  {
    label: "Setup",
    links: [
      { href: "/food-items", label: "Food Items", icon: UtensilsCrossed },
      // Local development only (npm run dev): the page itself 404s elsewhere.
      ...(process.env.NODE_ENV === "development"
        ? [{ href: "/dev-tools", label: "Dev tools", icon: Wrench }]
        : []),
    ],
  },
];

export function NavLink({
  href,
  label,
  icon: Icon,
  collapsed = false,
  onNavigate,
}: {
  href: string;
  label: string;
  icon: LucideIcon;
  collapsed?: boolean;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const isActive = pathname === href || pathname?.startsWith(`${href}/`);

  return (
    <Link
      href={href}
      onClick={onNavigate}
      title={collapsed ? label : undefined}
      className={`flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium ${
        collapsed ? "justify-center" : ""
      } ${
        isActive
          ? "bg-brand-red text-white"
          : "text-brand-brown-light hover:bg-brand-cream hover:text-brand-red"
      }`}
    >
      <Icon className="h-4 w-4 shrink-0" />
      {!collapsed && label}
    </Link>
  );
}

export function NavLinks({
  collapsed = false,
  onNavigate,
}: {
  collapsed?: boolean;
  onNavigate?: () => void;
}) {
  return (
    <nav className="flex flex-col gap-1">
      {NAV_GROUPS.map((group) => (
        <div key={group.label ?? "top"} className="flex flex-col gap-1">
          {group.label &&
            (collapsed ? (
              // No room for a label when collapsed: a thin divider instead.
              <hr className="mx-2 my-1.5 border-brand-tan" aria-hidden />
            ) : (
              <p className="px-3 pt-3 pb-0.5 text-[11px] font-semibold uppercase tracking-wide text-brand-brown-light/70">
                {group.label}
              </p>
            ))}
          {group.links.map((link) => (
            <NavLink
              key={link.href}
              href={link.href}
              label={link.label}
              icon={link.icon}
              collapsed={collapsed}
              onNavigate={onNavigate}
            />
          ))}
        </div>
      ))}
    </nav>
  );
}
