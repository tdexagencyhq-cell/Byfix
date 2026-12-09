import { notFound } from "next/navigation";
import { requireStaff } from "@/server/session";
import { draftView } from "@/server/checkin";
import { lookupPrices } from "@/server/price-list";
import { prisma } from "@/server/db";
import { audit } from "@/server/audit";
import { draftWarnings } from "@/server/warnings";
import { can } from "@/domain/permissions";
import { canSeeCost, marginSen } from "@/domain/price";
import { ConfirmForm, type PriceOption } from "./ConfirmForm";

export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: Promise<{ draftId: string }> }) {
  const staff = await requireStaff("checkin.confirm");
  const { draftId } = await params;
  const view = await draftView(draftId).catch(() => null);
  if (!view) notFound();

  // PDPA: showing an existing customer's profile/history to counter staff is a profile view.
  if (view.existingCustomer) await audit(staff.id, "customer.view", view.existingCustomer.id);

  const seeCost = canSeeCost(staff.roles);
  const items = await lookupPrices(view.brand, view.model);
  // Cost never leaves the server: margin is computed here and only for OWNER/MANAGER.
  const options: PriceOption[] = items.map((p) => ({
    id: p.id,
    repairType: p.repairType,
    grade: p.grade,
    priceSen: p.priceSen,
    warrantyMonths: p.warrantyMonths,
    marginSen: seeCost ? marginSen(p) : null,
  }));
  const techs = await prisma.staff.findMany({
    where: { active: true, roles: { has: "TECHNICIAN" } },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });

  const warnings = await draftWarnings({ phone: view.phone, wasWet: view.wasWet });
  const { signatureUrl, ...rest } = view;
  return (
    <main>
      <ConfirmForm
        draft={{ ...rest, createdAt: view.createdAt.toISOString() }}
        signatureUrl={signatureUrl}
        options={options}
        techs={techs}
        seeCost={seeCost}
        warnings={warnings}
        canOverride={can(staff.roles, "guard.override")}
      />
    </main>
  );
}
