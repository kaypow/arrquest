import { redirect } from "next/navigation";
import { AdminConsole } from "@/components/AdminConsole";
import { AppHeader } from "@/components/AppHeader";
import { getCurrentUser } from "@/lib/auth/session";
import { APP_VERSION } from "@/lib/version";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") {
    redirect("/");
  }

  return (
    <>
      <AppHeader user={user} />
      <AdminConsole currentUserId={user.id} appVersion={APP_VERSION} />
    </>
  );
}
