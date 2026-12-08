import { execSync } from "node:child_process";
import { E2E_DATABASE_URL, E2E_OWNER_PASSWORD } from "./env";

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
    await prisma.staff.create({
      data: {
        name: "Owner",
        username: "owner",
        passwordHash: await bcrypt.hash(E2E_OWNER_PASSWORD, 4),
        roles: ["OWNER"],
      },
    });
  } finally {
    await prisma.$disconnect();
  }
}
