"use server";
import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/server/db";
import { requireStaff } from "@/server/session";

export type StaffFormState = {
  error?: string;
  ok?: boolean;
  /** Echoed back so React 19's post-action form reset does not wipe what was typed. */
  values?: { name: string; username: string; roles: string[] };
};

const ROLES = ["OWNER", "MANAGER", "TECHNICIAN", "COUNTER", "SOCIAL_ADMIN"] as const;

const schema = z.object({
  name: z.string().trim().min(1, "Nama wajib diisi"),
  username: z.string().trim().toLowerCase().min(1, "Nama pengguna wajib diisi"),
  password: z.string().min(8, "Kata laluan sekurang-kurangnya 8 aksara"),
  roles: z.array(z.enum(ROLES)).min(1, "Pilih sekurang-kurangnya satu peranan"),
});

export async function createStaffAction(_prev: StaffFormState, form: FormData): Promise<StaffFormState> {
  await requireStaff("staff.manage");
  const parsed = schema.safeParse({
    name: form.get("name"),
    username: form.get("username"),
    password: form.get("password"),
    roles: form.getAll("roles"),
  });
  const values = {
    name: String(form.get("name") ?? ""),
    username: String(form.get("username") ?? ""),
    roles: form.getAll("roles").map(String),
  };
  if (!parsed.success) return { error: parsed.error.issues[0].message, values };
  const { name, username, password, roles } = parsed.data;
  if (await prisma.staff.findFirst({ where: { username: { equals: username, mode: "insensitive" } } })) {
    return { error: "Nama pengguna sudah digunakan", values };
  }
  try {
    await prisma.staff.create({
      data: { name, username, roles, passwordHash: await bcrypt.hash(password, 12) },
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return { error: "Nama pengguna sudah digunakan", values };
    }
    throw e;
  }
  revalidatePath("/staf");
  return { ok: true };
}

export async function deactivateStaffAction(form: FormData) {
  const me = await requireStaff("staff.manage");
  const id = String(form.get("id") ?? "");
  if (!id || id === me.id) return; // owner cannot deactivate themselves
  await prisma.staff.updateMany({ where: { id }, data: { active: false } });
  revalidatePath("/staf");
}
