import { execSync } from "node:child_process";
import { E2E_DATABASE_URL, E2E_OWNER_PASSWORD, E2E_STAFF_PASSWORD } from "./env";

/** Migrates the dedicated byfix_e2e database, wipes staff and seeds a fresh owner. */
export default async function globalSetup() {
  process.env.DATABASE_URL = E2E_DATABASE_URL;
  execSync("npx prisma migrate deploy", { stdio: "inherit", env: process.env });
  const { PrismaClient } = await import("@prisma/client");
  const bcrypt = (await import("bcryptjs")).default;
  const prisma = new PrismaClient({ datasourceUrl: E2E_DATABASE_URL });
  try {
    await prisma.$executeRawUnsafe('TRUNCATE TABLE "Staff" CASCADE');
    await prisma.$executeRawUnsafe('TRUNCATE TABLE "PriceItem"');
    for (const t of ["Customer", "CheckinDraft", "TicketCounter", "QueueEntry", "QueueCounter", "OtpCode", "AuditLog"]) {
      await prisma.$executeRawUnsafe(`TRUNCATE TABLE "${t}" CASCADE`);
    }
    await prisma.staff.create({
      data: {
        name: "Owner",
        username: "owner",
        passwordHash: await bcrypt.hash(E2E_OWNER_PASSWORD, 4),
        roles: ["OWNER"],
      },
    });
    const staffHash = await bcrypt.hash(E2E_STAFF_PASSWORD, 4);
    await prisma.staff.createMany({
      data: [
        { name: "Kaunter Satu", username: "kaunter1", passwordHash: staffHash, roles: ["COUNTER"] },
        { name: "Pengurus Satu", username: "pengurus1", passwordHash: staffHash, roles: ["MANAGER"] },
        { name: "Teknik Satu", username: "teknik1", passwordHash: staffHash, roles: ["TECHNICIAN"] },
      ],
    });
  } finally {
    await prisma.$disconnect();
  }
}
