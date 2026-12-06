import { AppShell } from "@/components/app-shell";
import { getCurrentUser } from "@/lib/auth-user";

export default async function AuthenticatedLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const user = await getCurrentUser();

  // クライアントへ渡すのはメニューに出す項目だけにする（内部の users.id は送らない）
  return (
    <AppShell
      user={
        user && { name: user.name, email: user.email, image: user.image }
      }
    >
      {children}
    </AppShell>
  );
}
