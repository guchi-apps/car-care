import Link from "next/link";

import { SidebarMenuButton } from "@/components/sidebar-menu-button";

type AppHeaderProps = {
  title: string;
  subtitle?: string;
  showHomeLink?: boolean;
  backHref?: string;
  backLabel?: string;
};

/**
 * 画面の上端。帯は持たず、浮いたハンバーガーボタン（lg 未満だけ）と、
 * 本文と一緒にスクロールする見出しを置く（#326）。
 */
export function AppHeader({
  title,
  subtitle,
  showHomeLink = false,
  backHref,
  backLabel = "戻る",
}: AppHeaderProps) {
  const navigationLink = backHref ? (
    <Link
      href={backHref}
      className="mb-1 inline-flex items-center text-sm text-muted transition hover:text-foreground"
    >
      ← {backLabel}
    </Link>
  ) : showHomeLink ? (
    <Link
      href="/"
      className="mb-1 inline-flex items-center text-sm text-muted transition hover:text-foreground"
    >
      ← ホーム
    </Link>
  ) : null;

  return (
    <>
      <SidebarMenuButton />
      <header className="app-page-heading mx-auto w-full max-w-3xl px-4 sm:px-6 lg:max-w-5xl">
        <div className="min-w-0">
          {navigationLink}
          <h1 className="truncate text-xl font-bold text-foreground">{title}</h1>
          {subtitle && <p className="truncate text-sm text-muted">{subtitle}</p>}
        </div>
      </header>
    </>
  );
}
