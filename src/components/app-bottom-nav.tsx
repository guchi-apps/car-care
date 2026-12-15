"use client";

import Link from "next/link";
import { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

import { AppIcon } from "@/components/app-icon";
import { bottomNavItems, etcNavItem, isNavActive, type NavItem } from "@/lib/nav-items";

function BottomNavLinkContent({ item }: { item: NavItem }) {
  const { pending } = useLinkStatus();

  return (
    <>
      <AppIcon
        name={item.icon}
        className={`h-6 w-6 transition-opacity ${pending ? "opacity-70" : ""}`}
      />
      <span className="max-w-full truncate px-0.5">{item.title}</span>
      <span
        aria-hidden
        className={`app-bottom-nav-hint ${pending ? "is-pending" : ""}`}
      />
    </>
  );
}

function BottomNavItem({
  item,
  pathname,
  highlighted,
  onNavigate,
}: {
  item: NavItem;
  pathname: string;
  highlighted: boolean;
  onNavigate: (href: string) => void;
}) {
  const active = item.href ? isNavActive(pathname, item.href) : false;

  return (
    <li className="min-w-0 flex-1">
      <Link
        href={item.href!}
        onClick={() => onNavigate(item.href!)}
        className={`relative flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-full px-1 py-1 text-[10px] transition active:scale-[0.97] sm:px-2 sm:text-xs ${
          highlighted
            ? "app-bottom-nav-selected font-bold text-accent-text"
            : "font-medium text-slate-700 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100"
        }`}
        aria-current={active && highlighted ? "page" : undefined}
      >
        <BottomNavLinkContent item={item} />
      </Link>
    </li>
  );
}

export function AppBottomNav({ showEtc = false }: { showEtc?: boolean }) {
  const pathname = usePathname();
  const [optimisticHref, setOptimisticHref] = useState<string | null>(null);
  const navigationSettled =
    optimisticHref !== null && isNavActive(pathname, optimisticHref);
  const pendingHref = navigationSettled ? null : optimisticHref;
  const items = showEtc ? [...bottomNavItems, etcNavItem] : bottomNavItems;

  return (
    <nav
      className="app-bottom-nav pointer-events-none fixed inset-x-0 z-50 lg:hidden"
      aria-label="メインナビゲーション"
    >
      <ul className="app-glass app-bottom-nav-bar pointer-events-auto mx-auto flex w-full max-w-md items-stretch rounded-full p-1">
        {items.map((item) => {
          const href = item.href!;
          const pathnameActive = isNavActive(pathname, href);
          const highlighted = pendingHref ? pendingHref === href : pathnameActive;

          return (
            <BottomNavItem
              key={href}
              item={item}
              pathname={pathname}
              highlighted={highlighted}
              onNavigate={setOptimisticHref}
            />
          );
        })}
      </ul>
    </nav>
  );
}
