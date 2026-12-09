import { test, expect, describe } from "vitest";
import { can, canViewPassword, type Role, type Action } from "@/domain/permissions";

describe("canViewPassword", () => {
  test("only assigned tech in DIAGNOSIS/SEDANG_BAIKI", () => {
    const tech = { id: "t1", roles: ["TECHNICIAN"] as Role[] };
    expect(canViewPassword(tech, { assignedTechId: "t1", status: "DIAGNOSIS" })).toBe(true);
    expect(canViewPassword(tech, { assignedTechId: "t1", status: "SEDANG_BAIKI" })).toBe(true);
    expect(canViewPassword(tech, { assignedTechId: "t1", status: "QC" })).toBe(false);
    expect(canViewPassword(tech, { assignedTechId: "t2", status: "SEDANG_BAIKI" })).toBe(false);
    expect(canViewPassword(tech, { assignedTechId: null, status: "DIAGNOSIS" })).toBe(false);
  });

  test("counter never reveals the password", () => {
    expect(canViewPassword({ id: "c1", roles: ["COUNTER"] }, { assignedTechId: "c1", status: "DIAGNOSIS" })).toBe(false);
  });

  test("owner/manager/social admin cannot view even if assigned", () => {
    const t = { assignedTechId: "t1", status: "DIAGNOSIS" } as const;
    expect(canViewPassword({ id: "t1", roles: ["OWNER"] }, t)).toBe(false);
    expect(canViewPassword({ id: "t1", roles: ["MANAGER"] }, t)).toBe(false);
    expect(canViewPassword({ id: "t1", roles: ["SOCIAL_ADMIN"] }, t)).toBe(false);
  });

  test("assigned tech who also holds another role can view", () => {
    expect(
      canViewPassword({ id: "t1", roles: ["COUNTER", "TECHNICIAN"] }, {
        assignedTechId: "t1",
        status: "DIAGNOSIS",
      }),
    ).toBe(true);
  });
});

describe("can", () => {
  test("social admin has no ticket access", () => {
    expect(can(["SOCIAL_ADMIN"], "ticket.status")).toBe(false);
    expect(can(["SOCIAL_ADMIN"], "inbox.use")).toBe(true);
  });

  test("matrix", () => {
    const matrix: Record<Action, Role[]> = {
      "checkin.confirm": ["OWNER", "MANAGER", "TECHNICIAN", "COUNTER"],
      "ticket.view": ["OWNER", "MANAGER", "TECHNICIAN", "COUNTER"],
      "ticket.status": ["OWNER", "MANAGER", "TECHNICIAN"],
      "payment.record": ["OWNER", "MANAGER", "COUNTER", "TECHNICIAN"],
      "ticket.quote": ["OWNER", "MANAGER", "TECHNICIAN"],
      "inbox.use": ["OWNER", "MANAGER", "SOCIAL_ADMIN"],
      "price.edit": ["OWNER"],
      "staff.manage": ["OWNER"],
      "customer.view": ["OWNER", "MANAGER", "TECHNICIAN", "COUNTER", "SOCIAL_ADMIN"],
      "customer.tag": ["OWNER", "MANAGER", "TECHNICIAN", "COUNTER"],
      "customer.export": ["OWNER", "MANAGER"],
      "customer.edit": ["OWNER", "MANAGER"],
      "guard.override": ["OWNER", "MANAGER"],
      "message.resend": ["OWNER", "MANAGER", "TECHNICIAN", "COUNTER"],
      "pdpa.manage": ["OWNER"],
    };
    const all: Role[] = ["OWNER", "MANAGER", "TECHNICIAN", "COUNTER", "SOCIAL_ADMIN"];
    for (const [action, allowed] of Object.entries(matrix) as [Action, Role[]][]) {
      for (const role of all) {
        expect(can([role], action), `${role} ${action}`).toBe(allowed.includes(role));
      }
    }
  });

  test("counter closes tickets through payment.record, not ticket.status", () => {
    expect(can(["COUNTER"], "payment.record")).toBe(true);
    expect(can(["COUNTER"], "ticket.status")).toBe(false);
  });

  test("multi-role: true if any role grants", () => {
    expect(can(["COUNTER", "TECHNICIAN"], "ticket.status")).toBe(true);
    expect(can(["COUNTER", "SOCIAL_ADMIN"], "ticket.status")).toBe(false);
    expect(can([], "customer.view")).toBe(false);
  });
});
