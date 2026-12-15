import type { AppIconName } from "@/components/app-icon";

export type MenuItem = {
  title: string;
  desc: string;
  icon: AppIconName;
  href?: string;
  ready?: boolean;
  accent: string;
  iconBg: string;
};

const fuelAccent =
  "bg-surface hover:border-amber-400 dark:hover:border-amber-500";
const fuelIconBg = "bg-amber-100 dark:bg-amber-900/40";

export const menuItems: MenuItem[] = [
  {
    title: "走行距離",
    desc: "今のメーター値・走行距離の記録",
    icon: "gauge",
    href: "/odometer",
    ready: true,
    accent: "bg-surface hover:border-sky-400 dark:hover:border-sky-500",
    iconBg: "bg-sky-100 dark:bg-sky-900/40",
  },
  {
    title: "給油",
    desc: "燃費・ガソリン代・履歴",
    icon: "chart",
    href: "/fuel",
    ready: true,
    accent: fuelAccent,
    iconBg: fuelIconBg,
  },
  {
    title: "メンテナンス",
    desc: "カテゴリ別の整備履歴",
    icon: "wrench",
    href: "/maintenance",
    ready: true,
    accent:
      "bg-surface hover:border-violet-400 dark:hover:border-violet-500",
    iconBg: "bg-violet-100 dark:bg-violet-900/40",
  },
  {
    title: "車両管理",
    desc: "複数台・買い替え対応",
    icon: "car",
    href: "/vehicles",
    ready: true,
    accent:
      "bg-surface hover:border-emerald-400 dark:hover:border-emerald-500",
    iconBg: "bg-emerald-100 dark:bg-emerald-900/40",
  },
  {
    title: "設定",
    desc: "ブランド・登録店舗・メンテカテゴリ",
    icon: "settings",
    href: "/settings",
    ready: true,
    accent:
      "bg-surface-muted",
    iconBg: "bg-slate-100 dark:bg-slate-700",
  },
];

export type NavItem = {
  title: string;
  href?: string;
  icon: AppIconName;
  ready?: boolean;
};

export const navItems: NavItem[] = [
  ...menuItems.map(({ title, href, icon, ready }) => ({
    title,
    href,
    icon,
    ready,
  })),
];

/** ETC の利用明細（#389）。許可されたアカウントにだけ、サイドバーと下部メニューへ足す。 */
export const etcNavItem: NavItem = { title: "ETC", href: "/etc", icon: "route" };

/** Bottom nav / sidebar のアクティブ判定 */
export function isNavActive(pathname: string, href: string) {
  if (href === "/") {
    return pathname === "/";
  }
  // 給油入力 (/fuel/new) は独立メニューを持たないので「給油」として扱う
  // （モーダルで開くと pathname が /fuel/new になる）
  if (href === "/fuel") {
    return pathname === "/fuel" || pathname === "/fuel/new";
  }
  // メンテナンス入力 (/maintenance/new) も同様にモーダルで開く（#350）
  if (href === "/maintenance") {
    return pathname === "/maintenance" || pathname === "/maintenance/new";
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** モバイル下部ナビ（走行距離・給油・メンテナンス）。走行距離は旧ホームの代わり（#403） */
export const bottomNavItems: NavItem[] = [
  { title: "走行距離", href: "/odometer", icon: "gauge" },
  { title: "給油", href: "/fuel", icon: "chart" },
  { title: "メンテナンス", href: "/maintenance", icon: "wrench" },
];
