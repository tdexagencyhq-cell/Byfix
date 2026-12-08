import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  const password = process.env.SEED_OWNER_PASSWORD;
  if (!password) throw new Error("SEED_OWNER_PASSWORD wajib ditetapkan");
  const passwordHash = await bcrypt.hash(password, 12);
  await prisma.staff.upsert({
    where: { username: "owner" },
    update: { passwordHash },
    create: { name: "Owner", username: "owner", passwordHash, roles: ["OWNER"] },
  });
  if (process.env.NODE_ENV !== "production" && (await prisma.priceItem.count()) === 0) {
    await prisma.priceItem.createMany({
      data: [
        { brand: "Apple", model: "iPhone 12", repairType: "Tukar skrin", priceSen: 35000, warrantyMonths: 3 },
        { brand: "Samsung", model: "Galaxy A54", repairType: "Tukar bateri", priceSen: 12000, warrantyMonths: 3 },
        { brand: "Xiaomi", model: "Redmi Note 12", repairType: "Tukar port cas", priceSen: 9000, warrantyMonths: 1 },
      ],
    });
  }
}

main().finally(() => prisma.$disconnect());
