import Link from "next/link";

import { SidebarMenuButton } from "@/components/sidebar-menu-button";

type AppHeaderProps = {
  title: string;
  backHref?: string;
  backLabel?: string;
};

/**
 * 画面の上端。左上は浮いたハンバーガーボタン（lg 未満だけ）、右上は車情報ボタン（AppShell）だけで、
 * 見出し・車名は表示しない（#332）。画面名は読み上げ用に sr-only の h1 で残す。
 * 戻る手段が他に無い下層ページだけ、戻るリンクを本文の上端に置く。
 */
export function AppHeader({ title, backHref, backLabel = "戻る" }: AppHeaderProps) {
  return (
    <>
      <SidebarMenuButton />
      <header className="app-page-heading mx-auto w-full max-w-3xl px-4 sm:px-6 lg:max-w-5xl">
        <h1 className="sr-only">{title}</h1>
        {backHref && (
          <Link
            href={backHref}
            className="inline-flex items-center text-sm text-muted transition hover:text-foreground"
          >
            ← {backLabel}
          </Link>
        )}
      </header>
    </>
  );
}
