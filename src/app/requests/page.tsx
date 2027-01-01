import { redirect } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { RequestsDashboard } from "@/components/RequestsDashboard";
import { getCurrentUser } from "@/lib/auth/session";
import { listMediaRequests } from "@/lib/requests/engine";

export const dynamic = "force-dynamic";

export default async function RequestsPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/");
  }

  const requests = listMediaRequests({ userId: user.id });

  return (
    <>
      <AppHeader user={user} />
      <RequestsDashboard
        initialRequests={requests}
        isAdmin={user.role === "admin"}
      />
    </>
  );
}
