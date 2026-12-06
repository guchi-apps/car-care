import { AppPage } from "@/components/app-page";
import { SidebarMenuButton } from "@/components/sidebar-menu-button";

export function AppRouteLoading() {
  return (
    <main className="flex min-h-full flex-1 flex-col">
      <SidebarMenuButton />
      <div className="app-page-heading" aria-hidden="true" />

      <div
        className="space-y-6"
        aria-busy="true"
        aria-label="読み込み中"
      >
        <AppPage className="space-y-6">
          <div className="app-card h-28 animate-pulse bg-surface-muted" />
          <div className="app-card h-40 animate-pulse bg-surface-muted" />
          <div className="app-card h-56 animate-pulse bg-surface-muted" />
        </AppPage>
      </div>
    </main>
  );
}
