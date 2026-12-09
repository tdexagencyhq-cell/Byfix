"use server";
import bcrypt from "bcryptjs";
import { redirect } from "next/navigation";
import { prisma } from "@/server/db";
import { getSession } from "@/server/session";
import { loginLimiter } from "@/server/login-limiter";
import { firstNavHref } from "@/lib/nav";

export type LoginState = { error?: string };

// Hash used to keep timing similar when the username does not exist.
const DUMMY_HASH = bcrypt.hashSync("dummy-password", 12);

export async function loginAction(_prev: LoginState, form: FormData): Promise<LoginState> {
  const username = String(form.get("username") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  if (!username || !password) return { error: "Nama pengguna atau kata laluan salah" };
  if (loginLimiter.isBlocked(username)) return { error: "Terlalu banyak cubaan, cuba lagi sebentar" };

  const staff = await prisma.staff.findUnique({ where: { username } });
  const ok = await bcrypt.compare(password, staff?.passwordHash ?? DUMMY_HASH);
  if (!staff || !ok || !staff.active) {
    loginLimiter.recordFailure(username);
    return { error: "Nama pengguna atau kata laluan salah" };
  }
  loginLimiter.reset(username);
  const session = await getSession();
  session.staffId = staff.id;
  session.issuedAt = Date.now();
  session.lastSeen = session.issuedAt;
  session.sv = staff.sessionVersion;
  await session.save();
  redirect(staff.mustChangePassword ? "/kata-laluan" : firstNavHref(staff.roles));
}

export async function logoutAction() {
  const session = await getSession();
  session.destroy();
  redirect("/login");
}
