import { redirect } from "next/navigation";
import { getCurrentSession } from "@/lib/auth";
import { listBatches } from "@/lib/db";
import DashboardClient from "@/components/DashboardClient";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const session = await getCurrentSession();
  if (!session) {
    redirect("/login");
  }

  const batches = await listBatches();

  return (
    <DashboardClient
      user={{
        id: session.sub,
        name: session.name,
        email: session.email,
        role: session.role,
      }}
      initialBatches={batches}
    />
  );
}
