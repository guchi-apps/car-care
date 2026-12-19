"use client";

import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useState } from "react";

import { AppBottomNav } from "@/components/app-bottom-nav";
import { AppSidebar, type SidebarUser } from "@/components/app-sidebar";
import {
  VehicleInfoButton,
  type VehicleInfo,
} from "@/components/vehicle-info-button";

type SidebarContextValue = {
  openSidebar: () => void;
};

/** 共通の枠（サイドバー・車情報ボタン・下部メニュー）を出さないページ。 */
const FULL_SCREEN_PATH = "/etc/map";

const SidebarContext = createContext<SidebarContextValue | null>(null);

export function useSidebar() {
  const context = useContext(SidebarContext);
  if (!context) {
    throw new Error("useSidebar must be used within AppShell");
  }
  return context;
}

export function AppShell({
  children,
  user,
  activeVehicle,
  showEtc = false,
}: {
  children: React.ReactNode;
  user: SidebarUser | null;
  activeVehicle: VehicleInfo | null;
  showEtc?: boolean;
}) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  // 高速道路の地図は全画面で開く（#450）。重ねて隠すのではなく描画しないので、
  // 地図の上のパネルと浮いたボタンが重ならず、見えないボタンへフォーカスも移らない
  const fullScreen = usePathname() === FULL_SCREEN_PATH;

  const openSidebar = useCallback(() => {
    setSidebarOpen(true);
  }, []);

  const closeSidebar = useCallback(() => {
    setSidebarOpen(false);
  }, []);

  return (
    <SidebarContext.Provider value={{ openSidebar }}>
      <div className="flex min-h-full">
        {!fullScreen && (
          <AppSidebar open={sidebarOpen} onClose={closeSidebar} user={user} showEtc={showEtc} />
        )}
        <div className="flex min-w-0 flex-1 flex-col">{children}</div>
        {!fullScreen && <VehicleInfoButton vehicle={activeVehicle} />}
        {!fullScreen && <AppBottomNav showEtc={showEtc} />}
      </div>
    </SidebarContext.Provider>
  );
}
