"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { AppIcon } from "@/components/app-icon";
import { SignOutButton } from "@/components/sign-out-button";
import { APP_VERSION } from "@/lib/app-version";
import { etcNavItem, isNavActive, navItems } from "@/lib/nav-items";

export type SidebarUser = {
  name: string | null;
  email: string;
  image: string | null;
};

type AppSidebarProps = {
  /** ETC の項目を出す（許可されたアカウントだけ）。 */
  showEtc?: boolean;
  open: boolean;
  onClose: () => void;
  user: SidebarUser | null;
};

/** メニュー下部のアカウント表示とログアウト（#326 でヘッダー右上から移した） */
function SidebarAccount({ user }: { user: SidebarUser | null }) {
  const displayName = user?.name?.trim() || "ユーザー";

  return (
    <div className="space-y-3">
      {user && (
        <div className="flex items-center gap-3">
          {user.image ? (
            <Image
              src={user.image}
              alt=""
              width={36}
              height={36}
              className="h-9 w-9 shrink-0 rounded-full object-cover"
              unoptimized
            />
          ) : (
            <span
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent/10 text-sm font-semibold text-accent-text dark:bg-accent/25"
              aria-hidden="true"
            >
              {displayName.charAt(0).toUpperCase()}
            </span>
          )}
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-foreground">
              {displayName}
            </p>
            <p className="truncate text-xs text-muted">{user.email}</p>
          </div>
        </div>
      )}
      <SignOutButton />
    </div>
  );
}

export function AppSidebar({ open, onClose, user, showEtc = false }: AppSidebarProps) {
  const pathname = usePathname();
  const items = showEtc ? [...navItems, etcNavItem] : navItems;

  return (
    <>
      {open && (
        <button
          type="button"
          aria-label="メニューを閉じる"
          className="fixed inset-0 z-[60] bg-slate-900/30 lg:hidden"
          onClick={onClose}
        />
      )}

      <aside
        className={`app-glass-panel fixed z-[70] flex w-64 flex-col overflow-hidden transition-[translate,visibility] duration-200 ease-out max-lg:top-[calc(env(safe-area-inset-top,0px)+0.5rem)] max-lg:bottom-[calc(env(safe-area-inset-bottom,0px)+0.5rem)] max-lg:left-2 lg:sticky lg:top-0 lg:z-auto lg:h-dvh lg:shrink-0 lg:self-start lg:border-r lg:border-border lg:bg-surface ${
          open ? "" : "max-lg:invisible max-lg:-translate-x-[calc(100%+1rem)]"
        }`}
      >
        <div className="border-b border-border px-4 py-5">
          <p className="text-xs font-medium tracking-wide text-muted uppercase">
            Car Care
          </p>
          <p className="mt-0.5 text-sm font-semibold text-foreground">メニュー</p>
        </div>

        <nav className="flex-1 overflow-y-auto p-3">
          <ul className="space-y-1">
            {items.map((item) => {
              const active = item.href ? isNavActive(pathname, item.href) : false;
              const disabled = !item.href;

              const content = (
                <>
                  <AppIcon name={item.icon} />
                  <span className="min-w-0 flex-1 truncate">{item.title}</span>
                  {disabled && (
                    <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-500 dark:bg-slate-700 dark:text-slate-400">
                      準備中
                    </span>
                  )}
                </>
              );

              const className = `flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                active
                  ? "bg-accent/10 text-accent-text dark:bg-accent/20"
                  : disabled
                    ? "cursor-default text-slate-400 dark:text-slate-500"
                    : "text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              }`;

              return (
                <li key={item.title}>
                  {item.href ? (
                    <Link
                      href={item.href}
                      className={className}
                      aria-current={active ? "page" : undefined}
                      onClick={onClose}
                    >
                      {content}
                    </Link>
                  ) : (
                    <span className={className} aria-disabled="true">
                      {content}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="border-t border-border px-4 py-3">
          <SidebarAccount user={user} />
          <p className="mt-2 text-center text-xs text-slate-400 dark:text-slate-500">
            v{APP_VERSION}
          </p>
        </div>
      </aside>
    </>
  );
}
