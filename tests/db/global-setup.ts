import { execSync } from "node:child_process";

export default function setup() {
  const url = process.env.DATABASE_URL ?? "";
  if (!/byfix_test/.test(url)) throw new Error("DB tests must run against byfix_test (use npm run test:db)");
  execSync("npx prisma migrate deploy", { stdio: "inherit", env: process.env });
}
