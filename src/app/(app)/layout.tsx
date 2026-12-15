import { AppShell } from "@/components/app-shell";
import { getCurrentUser } from "@/lib/auth-user";
import { isEtcAvailableFor } from "@/lib/etc/sync";
import {
  formatDateJa,
  formatFuelType,
  getVehicleSubtitle,
} from "@/lib/vehicle-display";
import { getActiveVehicle } from "@/lib/vehicles";

export default async function AuthenticatedLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const user = await getCurrentUser();

  // ETC は許可されたアカウントにだけメニューへ出す（#389）
  const showEtc = user ? await isEtcAvailableFor(user.email) : false;

  const vehicle = user ? await getActiveVehicle(user.id) : null;
  const fuelType = formatFuelType(vehicle?.fuelType);
  const activeVehicle = vehicle && {
    name: vehicle.name,
    subtitle: getVehicleSubtitle(vehicle),
    details: [
      fuelType ? { label: "燃料", value: fuelType } : null,
      vehicle.inspectionExpiry
        ? { label: "車検満了", value: formatDateJa(vehicle.inspectionExpiry) }
        : null,
      vehicle.licensePlate
        ? { label: "ナンバー", value: vehicle.licensePlate }
        : null,
    ].filter((d): d is { label: string; value: string } => d !== null),
  };

  // クライアントへ渡すのはメニューに出す項目だけにする（内部の users.id は送らない）
  return (
    <AppShell
      activeVehicle={activeVehicle}
      showEtc={showEtc}
      user={
        user && { name: user.name, email: user.email, image: user.image }
      }
    >
      {children}
    </AppShell>
  );
}
