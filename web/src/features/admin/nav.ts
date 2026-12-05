import {
  ChartColumnIcon,
  ClipboardListIcon,
  HistoryIcon,
  KeyRoundIcon,
  MailIcon,
  PackageIcon,
  ReceiptTextIcon,
  SettingsIcon,
  ShoppingBasketIcon,
  StarIcon,
  StoreIcon,
  TagIcon,
  UsersIcon,
  type LucideIcon,
} from "lucide-react";

export type AdminNavItem = {
  key:
    | "sellers"
    | "offers"
    | "orders"
    | "promotions"
    | "reviews"
    | "accounts"
    | "reports"
    | "shiftReports"
    | "audit"
    | "settings";
  href:
    | "/admin/sellers"
    | "/admin/offers"
    | "/admin/orders"
    | "/admin/promotions"
    | "/admin/reviews"
    | "/admin/accounts"
    | "/admin/reports"
    | "/admin/shift-reports"
    | "/admin/audit"
    | "/admin/settings";
  icon: LucideIcon;
};

export type AdminNavGroup = {
  /** The group's name above its items; the last group of Figma's sidebar has none. */
  key?: "operations" | "users";
  items: AdminNavItem[];
};

// The admin's menu, in the order of Figma's Admin/Sidebar (SEC-75 › Shell). An entry joins the menu with
// its screen, never before: an entry that opens nothing reads as a fault. The log is an entry of its own,
// not a page of the settings: it records far more than settings, and is read on its own.
export const adminNav: AdminNavGroup[] = [
  {
    key: "operations",
    items: [
      { key: "sellers", href: "/admin/sellers", icon: StoreIcon },
      { key: "offers", href: "/admin/offers", icon: PackageIcon },
      { key: "orders", href: "/admin/orders", icon: ReceiptTextIcon },
      { key: "promotions", href: "/admin/promotions", icon: TagIcon },
      { key: "reviews", href: "/admin/reviews", icon: StarIcon },
    ],
  },
  {
    key: "users",
    items: [{ key: "accounts", href: "/admin/accounts", icon: UsersIcon }],
  },
  {
    items: [
      { key: "reports", href: "/admin/reports", icon: ChartColumnIcon },
      { key: "shiftReports", href: "/admin/shift-reports", icon: ClipboardListIcon },
      { key: "audit", href: "/admin/audit", icon: HistoryIcon },
      { key: "settings", href: "/admin/settings", icon: SettingsIcon },
    ],
  },
];

/** The settings' pages, in the order of Figma's Admin/SettingsNav; a page joins with its screen. */
// Kept here, outside the client menu, so a server page can read it too.
export const settingsPages: Array<{
  key: "orderLimits" | "email" | "reportKeys";
  href: "/admin/settings/order-limits" | "/admin/settings/email" | "/admin/settings/report-keys";
  icon: LucideIcon;
}> = [
  { key: "orderLimits", href: "/admin/settings/order-limits", icon: ShoppingBasketIcon },
  { key: "email", href: "/admin/settings/email", icon: MailIcon },
  { key: "reportKeys", href: "/admin/settings/report-keys", icon: KeyRoundIcon },
];

/** Whether an entry is the page open: its own address or one under it. */
export function isWithin(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}
