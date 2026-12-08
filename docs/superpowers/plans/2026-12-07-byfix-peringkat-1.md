# Byfix Fasa 1 · Peringkat 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the paper service form (BSB-P04-F01) with a tablet web app: customer self check-in, counter confirmation with mandatory BEFORE photos, ticket status board with mandatory AFTER photos, extra-damage approval by WhatsApp link, diagnosis fee rule, password privacy, WhatsApp notifications + shared inbox on 011-5894 9041, basic CRM and search.

**Architecture:** One Next.js app serves staff screens (logged in, tablet-first) and public customer pages (check-in QR page, ticket status link `/t/[token]`, approval link `/q/[token]`). All business rules live as pure functions in `src/domain/` with unit tests; server actions and route handlers call domain functions, then Prisma. External services (WhatsApp Cloud API, object storage) sit behind small interfaces with fake implementations for tests.

**Tech Stack:** Next.js 15 (App Router, Server Actions), TypeScript strict, Tailwind CSS, Prisma + PostgreSQL 16, Vitest (unit + DB integration), Playwright (e2e, `--trace off`), S3-compatible storage via `@aws-sdk/client-s3`, `iron-session` for staff sessions, `@zxing/browser` for IMEI barcode scan, `zod` for input validation. **[Claude's call]** — the spec leaves stack to the builder.

**Spec:** `/home/user/docs/superpowers/specs/2026-12-07-byfix-sistem-design.md` (sections §7.1–7.6, §7.10, §7.12, §8 WhatsApp row, §10a step 1)

## Global Constraints

- All UI copy in **Bahasa Melayu**. Theme **merah, putih & hitam, gaya gelap premium** (owner's choice): page `#0A0A0A`, card `#141414`, raised `#1C1C1C`, border `#2A2A2A`, text `#FFFFFF` / muted `#A3A3A3`, accent `--byfix-red: #E30613` (primary buttons, active tab, alerts), success `#22C55E`, warning `#F59E0B`. Generous spacing, thin borders, no gradients. Contrast ≥ 4.5:1 for body text. Tablet-first (1024×768 landscape); public customer pages same dark theme, phone-first.
- Money stored as integer **sen** (`number`, RM1 = 100). Display `RM 250.00`.
- Phones stored normalized as `60XXXXXXXXX` (digits only, Malaysia country code).
- Diagnosis fee: **RM20** new customer, **RM10** returning; **waived** if any repair proceeds.
- Ticket number format: `R-YYMM-NNNN` (e.g. `R-2612-0003`), sequence resets monthly.
- Ticket cannot be created without **3 BEFORE photos**; status `SIAP_DIAMBIL` cannot be set without **3 AFTER photos**; `TUNGGU_PART` requires a parts ETA date.
- Password visible only to the **assigned technician**, only in `DIAGNOSIS` or `SEDANG_BAIKI`; every view logged; deleted when ticket reaches `SELESAI`, `DIBATALKAN`, or `TIDAK_DAPAT_DIBAIKI`+collected.
- WhatsApp notifications only on: `DITERIMA`, `MENUNGGU_KELULUSAN`, `TUNGGU_PART` (and when ETA passes), `SIAP_DIAMBIL`, `SELESAI` (invoice + warranty + Google review link in ONE message). Sent to primary **and** alternate number.
- Customer pages need **no app and no login** — access by unguessable token (≥128-bit random, base64url).
- Shop closed **Friday** (Asia/Kuala_Lumpur); all scheduling in that timezone.
- "Bagaimana anda mengetahui kami" options exactly: `Kenalan, FB, IG, TT, Website, Flyers, Lain-lain` (+ free text for Lain-lain); required for new customers.
- Warranty options exactly: 1, 3, 6 months.
- Roles: `OWNER, MANAGER, TECHNICIAN, COUNTER, SOCIAL_ADMIN` (a staff member may hold several). `SOCIAL_ADMIN` never sees passwords.
- **PDPA:** privacy notice in **BM and English**; separate consent for service (required) and marketing (optional, default off), each stored with notice version + timestamp; every staff view of a customer profile, data export and password reveal written to `AuditLog`.
- No payment gateway, POS, Bukku, claims, or reports in this plan (Peringkat 2/3). Deposit and final payment are recorded manually (method + amount).

## Review Focus

1. **Phone typed many ways** (`012-345 6789`, `+60 12-3456789`, `60123456789`, `0123456789 `) must resolve to the same customer — otherwise returning customers get charged RM20 and history splits. → test in Task 2.
2. **Both primary and alternate number answer the approval link** (or one taps twice) → the first decision wins; the second sees "Keputusan telah dibuat oleh 01X-XXX pada …" and nothing changes. → test in Task 4 and Task 11.
3. **Large/HEIC iPhone photos on weak shop Wi-Fi** → photos are resized client-side to ≤1600px JPEG before upload; a failed upload shows retry and does not count toward the 3 required. → test in Task 9.
4. **Two staff change the same ticket's status at once** → second write is rejected with "Tiket telah dikemas kini, muat semula" (optimistic `version` check), never a silent overwrite. → test in Task 6.
5. **WhatsApp send fails** (number invalid, template not approved, API down) → the status change still succeeds; the ticket shows "Mesej gagal dihantar" with a Hantar semula button. → test in Task 12.

---

## File Structure

```
byfix/
  docker-compose.yml                 # postgres for dev/test
  prisma/schema.prisma               # all models
  prisma/seed.ts                     # owner account, sample price list
  src/domain/                        # pure business rules, no I/O
    phone.ts  money.ts  fees.ts  status.ts  approval.ts
    notify-policy.ts  password-vault.ts  ticket-number.ts  permissions.ts
    business-hours.ts
  src/server/                        # I/O: db repos, services
    db.ts  session.ts  storage.ts  whatsapp/client.ts  whatsapp/templates.ts
    customers.ts  tickets.ts  photos.ts  quotes.ts  notifications.ts
    inbox.ts  price-list.ts  jobs.ts
  src/app/
    (staff)/layout.tsx  login/  papan/  kaunter/[draftId]/  tiket/[id]/
    (staff)/pelanggan/  (staff)/inbox/  (staff)/harga/
    daftar/            # public self check-in (QR target)
    t/[token]/         # public ticket status
    q/[token]/         # public approval
    api/whatsapp/webhook/route.ts   api/jobs/route.ts
  src/components/      # PhotoCapture, PatternPad, SignaturePad, ImeiScanner, StatusBadge
  tests/unit/  tests/db/  tests/e2e/
```

---

### Task 1: Project scaffold, theme, test tooling

**Files:**
- Create: `byfix/` (Next.js app), `docker-compose.yml`, `vitest.config.ts`, `playwright.config.ts`, `src/app/globals.css`, `src/app/layout.tsx`, `.env.example`
- Test: `tests/unit/smoke.test.ts`, `tests/e2e/smoke.spec.ts`

**Interfaces:**
- Produces: npm scripts `dev`, `test` (vitest unit), `test:db` (vitest with `DATABASE_URL` test DB), `e2e` (playwright); Tailwind colors `byfix-red`, `byfix-black`, `byfix-white`; `.env.example` keys: `DATABASE_URL, SESSION_SECRET, VAULT_KEY (32-byte base64), S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY, S3_SECRET_KEY, WA_PHONE_NUMBER_ID, WA_TOKEN, WA_VERIFY_TOKEN, WA_APP_SECRET, PUBLIC_BASE_URL, GOOGLE_REVIEW_URL`.

- [ ] **Step 1:** `git init byfix`, `npx create-next-app@15 byfix --ts --tailwind --app --src-dir --eslint`, add vitest, playwright, prisma, zod, iron-session. Docker-compose postgres 16 on 5432 with `byfix` and `byfix_test` DBs.
- [ ] **Step 2:** Write `tests/e2e/smoke.spec.ts`: visiting `/` shows text `BYFIX`, body background computes to `rgb(10, 10, 10)`, and a primary `<Button>` background computes to `rgb(227, 6, 19)`.
- [ ] **Step 3:** Run `npm run e2e -- --trace off` → FAIL.
- [ ] **Step 4:** Root layout (dark): top bar `#0A0A0A` with red BYFIX wordmark and thin bottom border, content on `#0A0A0A` with `#141414` cards, `lang="ms"`; base components `Button` (primary red / secondary outline), `Card`, `Badge`, `Drawer`, `Modal` in `src/components/ui/`.
- [ ] **Step 5:** Run `npm test && npm run e2e -- --trace off` → PASS.
- [ ] **Step 6:** Commit `chore: scaffold byfix app with theme and test tooling`.

---

### Task 2: Domain — phone, money, fees, ticket number

**Files:**
- Create: `src/domain/phone.ts`, `src/domain/money.ts`, `src/domain/fees.ts`, `src/domain/ticket-number.ts`
- Test: `tests/unit/phone.test.ts`, `tests/unit/fees.test.ts`, `tests/unit/ticket-number.test.ts`

**Interfaces:**
- Produces:
  - `normalizePhone(input: string): string | null` → `"60123456789"` or `null` if not a valid MY mobile/landline (9–11 digits after `60`).
  - `formatPhone(n: string): string` → `"012-345 6789"`.
  - `formatRM(sen: number): string` → `"RM 250.00"`.
  - `diagnosisFeeSen(isReturning: boolean): number` → `2000 | 1000`.
  - `finalChargeSen(t: { agreedSen: number | null; approvedExtrasSen: number; repairProceeded: boolean; isReturning: boolean; depositSen: number }): { totalSen: number; diagnosisFeeSen: number; balanceSen: number }`
  - `nextTicketNumber(now: Date, lastForMonth: string | null): string`

- [ ] **Step 1: Write failing tests**

```ts
test.each(["012-345 6789", "+60 12-3456789", "60123456789", " 0123456789 ", "012 3456789"])
  ("normalizes %s", (s) => expect(normalizePhone(s)).toBe("60123456789"));
test("rejects junk", () => { expect(normalizePhone("12345")).toBeNull(); expect(normalizePhone("abc")).toBeNull(); });
test("fee new vs returning", () => { expect(diagnosisFeeSen(false)).toBe(2000); expect(diagnosisFeeSen(true)).toBe(1000); });
test("fee waived when repair proceeds", () =>
  expect(finalChargeSen({ agreedSen: 25000, approvedExtrasSen: 8000, repairProceeded: true, isReturning: false, depositSen: 5000 }))
    .toEqual({ totalSen: 33000, diagnosisFeeSen: 0, balanceSen: 28000 }));
test("only diagnosis fee when refused", () =>
  expect(finalChargeSen({ agreedSen: null, approvedExtrasSen: 0, repairProceeded: false, isReturning: true, depositSen: 0 }))
    .toEqual({ totalSen: 1000, diagnosisFeeSen: 1000, balanceSen: 1000 }));
test("deposit larger than diagnosis fee gives negative balance (refund due)", () =>
  expect(finalChargeSen({ agreedSen: 25000, approvedExtrasSen: 0, repairProceeded: false, isReturning: false, depositSen: 5000 }).balanceSen).toBe(-3000));
test("ticket number", () => {
  const d = new Date("2026-12-07T10:00:00+08:00");
  expect(nextTicketNumber(d, null)).toBe("R-2612-0001");
  expect(nextTicketNumber(d, "R-2612-0041")).toBe("R-2612-0042");
  expect(nextTicketNumber(new Date("2027-01-01T00:05:00+08:00"), "R-2612-0042")).toBe("R-2701-0001");
});
```

- [ ] **Step 2:** `npm test -- phone fees ticket-number` → FAIL (not defined).
- [ ] **Step 3:** Implement. `isReturning` is decided by caller (Task 6: customer has ≥1 earlier ticket). Year/month taken in `Asia/Kuala_Lumpur`.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(domain): phone normalization, fees, ticket numbers`.

---

### Task 3: Domain — status machine and guards

**Files:**
- Create: `src/domain/status.ts`
- Test: `tests/unit/status.test.ts`

**Interfaces:**
- Produces:
  - `type TicketStatus = "DITERIMA"|"DIAGNOSIS"|"MENUNGGU_KELULUSAN"|"TUNGGU_PART"|"SEDANG_BAIKI"|"QC"|"SIAP_DIAMBIL"|"SELESAI"|"TIDAK_DAPAT_DIBAIKI"|"DIBATALKAN"`
  - `STATUS_LABEL: Record<TicketStatus,string>` (BM labels, e.g. `TUNGGU_PART: "Tunggu part"`)
  - `checkTransition(from: TicketStatus, to: TicketStatus, ctx: { beforePhotos: number; afterPhotos: number; partsEta: Date | null; paymentRecorded: boolean; pendingQuote: boolean }): { ok: true } | { ok: false; reason: string }`
  - `isTerminal(s: TicketStatus): boolean` (`SELESAI`, `DIBATALKAN`)

Allowed edges (anything else → `"Perubahan status tidak dibenarkan"`):
```
DITERIMA → DIAGNOSIS, DIBATALKAN
DIAGNOSIS → MENUNGGU_KELULUSAN, TUNGGU_PART, SEDANG_BAIKI, TIDAK_DAPAT_DIBAIKI
MENUNGGU_KELULUSAN → DIAGNOSIS, TUNGGU_PART, SEDANG_BAIKI, TIDAK_DAPAT_DIBAIKI   (set by approval outcome; DIAGNOSIS = customer refused, tech decides next)
TUNGGU_PART → SEDANG_BAIKI, MENUNGGU_KELULUSAN
SEDANG_BAIKI → QC, MENUNGGU_KELULUSAN, TUNGGU_PART, TIDAK_DAPAT_DIBAIKI
QC → SIAP_DIAMBIL, SEDANG_BAIKI
SIAP_DIAMBIL → SELESAI
TIDAK_DAPAT_DIBAIKI → SELESAI
```

- [ ] **Step 1: Write failing tests**

```ts
const ctx = { beforePhotos: 3, afterPhotos: 0, partsEta: null, paymentRecorded: false, pendingQuote: false };
test("cannot skip to SIAP without after photos", () =>
  expect(checkTransition("QC","SIAP_DIAMBIL",{...ctx, afterPhotos: 2})).toEqual({ ok:false, reason:"Ambil 3 gambar SELEPAS dahulu" }));
test("SIAP ok with 3 after photos", () => expect(checkTransition("QC","SIAP_DIAMBIL",{...ctx, afterPhotos: 3}).ok).toBe(true));
test("SEDANG_BAIKI needs before photos", () =>
  expect(checkTransition("DIAGNOSIS","SEDANG_BAIKI",{...ctx, beforePhotos: 2})).toEqual({ ok:false, reason:"Ambil 3 gambar SEBELUM dahulu" }));
test("TUNGGU_PART needs ETA", () =>
  expect(checkTransition("DIAGNOSIS","TUNGGU_PART",ctx)).toEqual({ ok:false, reason:"Isi anggaran tarikh part sampai" }));
test("SEDANG_BAIKI blocked while quote pending", () =>
  expect(checkTransition("MENUNGGU_KELULUSAN","SEDANG_BAIKI",{...ctx, pendingQuote: true}).ok).toBe(false));
test("SELESAI needs payment recorded", () =>
  expect(checkTransition("SIAP_DIAMBIL","SELESAI",ctx)).toEqual({ ok:false, reason:"Rekod bayaran dahulu" }));
test("illegal edge", () => expect(checkTransition("DITERIMA","SELESAI",ctx).ok).toBe(false));
test("terminal is final", () => expect(checkTransition("SELESAI","DIAGNOSIS",ctx).ok).toBe(false));
```

- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(domain): ticket status machine with guards`.

---

### Task 4: Domain — approval, notification policy, business hours

**Files:**
- Create: `src/domain/approval.ts`, `src/domain/notify-policy.ts`, `src/domain/business-hours.ts`
- Test: `tests/unit/approval.test.ts`, `tests/unit/notify-policy.test.ts`, `tests/unit/business-hours.test.ts`

**Interfaces:**
- Produces:
  - `type QuoteDecision = "SETUJU"|"TOLAK"|"NAK_BERCAKAP"`
  - `quoteNeedsCustomer(extraSen: number, autoApproveLimitSen: number | null): boolean` (false when `extraSen <= limit`)
  - `applyDecision(q: { decision: QuoteDecision | null; decidedBy: string | null; decidedAt: Date | null }, input: { decision: QuoteDecision; byPhone: string; at: Date }): { changed: boolean; quote: {...same shape} }` — `NAK_BERCAKAP` does not lock the quote (decision stays null, flag `wantsCall` set); `SETUJU`/`TOLAK` lock it; first lock wins.
  - `needsReminder(q: { sentAt: Date; decision: QuoteDecision | null; remindedAt: Date | null }, now: Date): boolean` — true once ≥24h after `sentAt`, undecided, not reminded yet.
  - `type NotifyEvent = { kind: "STATUS"; to: TicketStatus } | { kind: "PARTS_LATE" } | { kind: "QUOTE_SENT" } | { kind: "QUOTE_REMINDER" }`
  - `shouldNotify(e: NotifyEvent): boolean` — true for STATUS to `DITERIMA|MENUNGGU_KELULUSAN|TUNGGU_PART|SIAP_DIAMBIL|SELESAI`, and for `PARTS_LATE`, `QUOTE_SENT`, `QUOTE_REMINDER`.
  - `recipients(t: { primaryPhone: string; altPhone: string | null }): string[]` (deduplicated)
  - `isShopOpen(now: Date, hours: { open: "10:00"; close: "21:00" }): boolean` — false all Friday (Asia/Kuala_Lumpur). **[Claude's call]** default hours 10:00–21:00, configurable in settings.

- [ ] **Step 1: Write failing tests**

```ts
test("auto-approve under limit", () => { expect(quoteNeedsCustomer(5000, 8000)).toBe(false); expect(quoteNeedsCustomer(9000, 8000)).toBe(true); expect(quoteNeedsCustomer(1, null)).toBe(true); });
test("first decision wins", () => {
  const a = applyDecision({decision:null,decidedBy:null,decidedAt:null},{decision:"SETUJU",byPhone:"60111",at:new Date(1)});
  const b = applyDecision(a.quote,{decision:"TOLAK",byPhone:"60222",at:new Date(2)});
  expect(b.changed).toBe(false); expect(b.quote.decision).toBe("SETUJU"); expect(b.quote.decidedBy).toBe("60111");
});
test("NAK_BERCAKAP does not lock", () => expect(applyDecision({decision:null,decidedBy:null,decidedAt:null},{decision:"NAK_BERCAKAP",byPhone:"60111",at:new Date()}).quote.decision).toBeNull());
test("reminder after 24h once", () => {
  const sentAt = new Date("2026-12-07T10:00:00+08:00");
  expect(needsReminder({sentAt,decision:null,remindedAt:null}, new Date("2026-12-08T09:59:00+08:00"))).toBe(false);
  expect(needsReminder({sentAt,decision:null,remindedAt:null}, new Date("2026-12-08T10:00:00+08:00"))).toBe(true);
  expect(needsReminder({sentAt,decision:null,remindedAt:new Date()}, new Date("2026-12-09T10:00:00+08:00"))).toBe(false);
});
test("quiet statuses", () => { expect(shouldNotify({kind:"STATUS",to:"DIAGNOSIS"})).toBe(false); expect(shouldNotify({kind:"STATUS",to:"SIAP_DIAMBIL"})).toBe(true); });
test("recipients dedupe", () => expect(recipients({primaryPhone:"60111",altPhone:"60111"})).toEqual(["60111"]));
test("Friday closed", () => expect(isShopOpen(new Date("2026-12-11T12:00:00+08:00"), {open:"10:00",close:"21:00"})).toBe(false));
```

- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(domain): approval rules, notify policy, business hours`.

---

### Task 5: Domain — password vault and permissions

**Files:**
- Create: `src/domain/password-vault.ts`, `src/domain/permissions.ts`
- Test: `tests/unit/password-vault.test.ts`, `tests/unit/permissions.test.ts`

**Interfaces:**
- Produces:
  - `type DeviceSecret = { kind: "PIN"; value: string } | { kind: "PATTERN"; points: number[] /* 0–8 on 3×3 */ } | { kind: "TEXT"; value: string }`
  - `sealSecret(s: DeviceSecret, key: Buffer): string` / `openSecret(sealed: string, key: Buffer): DeviceSecret` — AES-256-GCM, random 12-byte IV, output `v1.<iv>.<tag>.<ciphertext>` base64url.
  - `canViewPassword(staff: { id: string; roles: Role[] }, t: { assignedTechId: string | null; status: TicketStatus }): boolean`
  - `type Role = "OWNER"|"MANAGER"|"TECHNICIAN"|"COUNTER"|"SOCIAL_ADMIN"`
  - `can(roles: Role[], action: Action): boolean`, `type Action = "checkin.confirm"|"ticket.status"|"ticket.quote"|"inbox.use"|"price.edit"|"staff.manage"|"customer.view"|"customer.tag"|"customer.export"|"guard.override"`

Permission matrix:
```
checkin.confirm: OWNER MANAGER TECHNICIAN COUNTER
ticket.status, ticket.quote: OWNER MANAGER TECHNICIAN
inbox.use: OWNER MANAGER SOCIAL_ADMIN
price.edit, staff.manage: OWNER
customer.view: all roles
customer.tag: OWNER MANAGER TECHNICIAN COUNTER
customer.export: OWNER MANAGER
guard.override: OWNER MANAGER
```

- [ ] **Step 1: Write failing tests**

```ts
const key = crypto.randomBytes(32);
test("roundtrip pattern", () => expect(openSecret(sealSecret({kind:"PATTERN",points:[0,4,8,5]},key),key)).toEqual({kind:"PATTERN",points:[0,4,8,5]}));
test("tamper detected", () => { const s = sealSecret({kind:"PIN",value:"1234"},key); expect(() => openSecret(s.slice(0,-2)+"AA",key)).toThrow(); });
test("same secret seals differently", () => expect(sealSecret({kind:"PIN",value:"1"},key)).not.toBe(sealSecret({kind:"PIN",value:"1"},key)));
test("only assigned tech in DIAGNOSIS/SEDANG_BAIKI", () => {
  const tech = { id:"t1", roles:["TECHNICIAN"] as Role[] };
  expect(canViewPassword(tech,{assignedTechId:"t1",status:"DIAGNOSIS"})).toBe(true);
  expect(canViewPassword(tech,{assignedTechId:"t1",status:"QC"})).toBe(false);
  expect(canViewPassword(tech,{assignedTechId:"t2",status:"SEDANG_BAIKI"})).toBe(false);
  expect(canViewPassword({id:"o",roles:["OWNER"]},{assignedTechId:"t1",status:"DIAGNOSIS"})).toBe(false);
});
test("social admin no tickets", () => { expect(can(["SOCIAL_ADMIN"],"ticket.status")).toBe(false); expect(can(["SOCIAL_ADMIN"],"inbox.use")).toBe(true); });
```

- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement with `node:crypto`. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(domain): password vault and role permissions`.

---

### Task 6: Database schema and ticket repository

**Files:**
- Create: `prisma/schema.prisma`, `prisma/seed.ts`, `src/server/db.ts`, `src/server/customers.ts`, `src/server/tickets.ts`
- Test: `tests/db/customers.test.ts`, `tests/db/tickets.test.ts`

**Interfaces:**
- Consumes: Task 2 `normalizePhone`, `nextTicketNumber`; Task 3 `checkTransition`; Task 5 `sealSecret`.
- Produces (models): `Staff{id,name,username,passwordHash,roles Role[],active}`, `Customer{id,phone(unique),name,email?,address?,source,sourceOther?,tags String[],createdAt}`, `CheckinDraft{id,token,payload Json,createdAt,consumedAt?}`, `PriceItem{id,brand,model,repairType,priceSen,warrantyMonths,active}`, `Ticket{id,number(unique),statusToken(unique),customerId,brand,model,imei?,problems String[],howDamaged?,wasWet Boolean?,altPhone?,altRelation?,autoApproveLimitSen?,needsPassword Boolean,secretSealed?,agreedSen?,priceItemId?,depositSen,depositMethod?,warrantyMonths,assignedTechId?,counterStaffId,etaDone DateTime,partsEta DateTime?,status,checklist Json,termsAcceptedAt,signatureKey,isReturning Boolean,paymentSen?,paymentMethod?,paidAt?,warrantyEndsAt?,version Int,createdAt}`, `TicketPhoto{id,ticketId,phase BEFORE|AFTER|QUOTE,storageKey,createdAt}`, `StatusEvent{id,ticketId,from,to,staffId,at}`, `Quote{id,ticketId,token(unique),items Json,extraSen,mediaKeys String[],autoApproved,sentAt,decision?,decidedBy?,decidedAt?,wantsCall,remindedAt?}`, `PasswordAccess{id,ticketId,staffId,at}`, `OutboundMessage{id,ticketId?,toPhone,template,params Json,status QUEUED|SENT|FAILED,error?,waMessageId?,createdAt}`, `Conversation{id,phone(unique),customerId?,assignedStaffId?,lastInboundAt?,unread Int}`, `InboxMessage{id,conversationId,direction IN|OUT,body,waMessageId?,staffId?,at}`.
- Produces (functions):
  - `findOrCreateCustomer(input: { phone: string; name: string; email?: string; address?: string; source?: Source; sourceOther?: string }): Promise<{ customer: Customer; isNew: boolean }>` — throws `"Sumber pelanggan wajib diisi"` if new and no source.
  - `isReturningCustomer(customerId: string): Promise<boolean>` — ≥1 ticket created before now.
  - `activeTicketsForPhone(phone: string): Promise<Ticket[]>` — status not terminal.
  - `createTicket(input: CreateTicketInput, staffId: string): Promise<Ticket>` — requires 3 BEFORE photo keys in input, generates number + `statusToken`, seals secret, sets `isReturning` before inserting.
  - `changeStatus(ticketId: string, to: TicketStatus, staffId: string, expectedVersion: number, extra?: { partsEta?: Date }): Promise<Ticket>` — runs `checkTransition` with counts from DB, increments `version`, writes `StatusEvent`, emits notify event (Task 12 hook `onTicketEvent`), purges `secretSealed` when moving to `SELESAI`/`DIBATALKAN`.
  - `searchTickets(q: string): Promise<Ticket[]>` — matches normalized phone, IMEI, or ticket number.

- [ ] **Step 1: Write failing DB tests** (run against `byfix_test`, truncate between tests)

```ts
test("same customer for different phone formats", async () => {
  const a = await findOrCreateCustomer({ phone:"012-345 6789", name:"Ali", source:"TT" });
  const b = await findOrCreateCustomer({ phone:"+60123456789", name:"Ali" });
  expect(b.customer.id).toBe(a.customer.id); expect(b.isNew).toBe(false);
});
test("new customer needs source", async () =>
  await expect(findOrCreateCustomer({ phone:"0191112222", name:"X" })).rejects.toThrow("Sumber pelanggan wajib diisi"));
test("createTicket rejects < 3 before photos", async () =>
  await expect(createTicket({ ...validInput, beforePhotoKeys:["a","b"] }, staffId)).rejects.toThrow("Ambil 3 gambar SEBELUM dahulu"));
test("second ticket marks returning", async () => {
  await createTicket(validInput, staffId); const t2 = await createTicket(validInput, staffId);
  expect(t2.isReturning).toBe(true);
});
test("stale version rejected", async () => {
  const t = await createTicket(validInput, staffId);
  await changeStatus(t.id, "DIAGNOSIS", staffId, t.version);
  await expect(changeStatus(t.id, "DIBATALKAN", staffId, t.version)).rejects.toThrow("Tiket telah dikemas kini, muat semula");
});
test("secret purged on SELESAI", async () => { /* drive ticket to SELESAI with photos+payment */ expect((await getTicket(id)).secretSealed).toBeNull(); });
test("search by phone, imei, number", async () => { /* expect each finds the ticket */ });
```

- [ ] **Step 2:** `npm run test:db` → FAIL.
- [ ] **Step 3:** Write schema, `prisma migrate dev --name init`, implement repos. Ticket number assignment inside a transaction with `SELECT ... FOR UPDATE` on the month's last number (or a `TicketCounter{yymm, last}` row) to avoid duplicates. Seed: one OWNER (`username: owner`, password from `SEED_OWNER_PASSWORD`).
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(db): schema, customers and ticket repository`.

---

### Task 7: Staff login, roles, staff management

**Files:**
- Create: `src/server/session.ts`, `src/app/login/page.tsx`, `src/app/(staff)/layout.tsx`, `src/app/(staff)/staf/page.tsx`
- Test: `tests/e2e/login.spec.ts`

**Interfaces:**
- Consumes: Task 5 `can`, `Role`.
- Produces: `getStaff(): Promise<StaffSession | null>`, `requireStaff(action?: Action): Promise<StaffSession>` (redirects to `/login` or throws 403 page "Tiada akses"); `StaffSession = { id; name; roles: Role[] }`. Passwords hashed with `bcryptjs`. **All staff** must accept the **ikrar privasi & kerahsiaan** (text: "Saya tidak akan membuka aplikasi, gambar atau mesej peribadi pelanggan, dan tidak akan mendedahkan data pelanggan kepada sesiapa."); staff sessions expire after 30 minutes idle on first login before any staff page loads; acceptance time stored on `Staff.privacyPledgedAt` (add field in Task 6 schema). Staff layout nav: **Papan Tiket · Kaunter · Pelanggan · Inbox · Harga · Staf** (items hidden per `can`), user name + role chip, Log keluar.

- [ ] **Step 1:** Write e2e: new staff logs in → redirected to ikrar privasi page until accepted; owner logs in → sees `Papan Tiket`; owner creates staff "Siti" with role `SOCIAL_ADMIN`; Siti logs in → nav shows `Inbox`, does not show `Kaunter`; visiting `/kaunter` shows `Tiada akses`. Wrong password shows `Nama pengguna atau kata laluan salah`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(auth): staff login and role-based navigation`.

---

### Task 8: Price list (import + lookup + edit)

**Files:**
- Create: `src/server/price-list.ts`, `src/app/(staff)/harga/page.tsx`
- Test: `tests/db/price-list.test.ts`

**Interfaces:**
- Produces:
  - `importPriceCsv(csv: string, mapping: { brand: string; model: string; repairType: string; price: string; warrantyMonths?: string }): Promise<{ created: number; updated: number; errors: { row: number; message: string }[] }>` — upsert on (brand, model, repairType); price parsed from `"250"`, `"250.00"`, `"RM250"`, `"RM 1,250.00"`.
  - `lookupPrices(brand: string, model: string): Promise<PriceItem[]>`
  - `listBrands(): Promise<string[]>`, `listModels(brand: string): Promise<string[]>`
- **Grades & margin (owner decision 8 Dec):** `PriceItem` gains `grade String?` (e.g. `OLED`, `INCELL`; null for repairs with one option such as battery), `costSen Int?` (part cost, visible to OWNER/MANAGER only), and per-item `warrantyMonths`. Unique key becomes (brand, model, repairType, grade). Default warranty when the CSV has no warranty column: grade `OLED` → **3 months**, `INCELL` → **1 month**, otherwise 3 months. `lookupPrices` returns all grades for a repair so the counter can show them side by side. Export `marginSen(item): number | null` (`priceSen - costSen`, null if no cost) in `src/domain/price.ts`. The price page shows cost and margin columns only to OWNER/MANAGER; CSV mapping gains optional `grade` and `cost` columns.
- Note: the real Niagawan export format is not yet known. The import page lets the owner pick which CSV column is which (mapping UI), so no code change is needed when the file arrives. Missing warranty column → default 3 months **[Claude's call]**, editable per row.

- [ ] **Step 1: Write failing tests**

```ts
test("parses RM formats", async () => {
  const r = await importPriceCsv("Jenama,Model,Repair,Harga\nApple,iPhone 13,Tukar skrin,RM 1,250.00\nApple,iPhone 13,Bateri,180", map);
  expect(r.created).toBe(2); expect((await lookupPrices("Apple","iPhone 13")).find(p=>p.repairType==="Tukar skrin")!.priceSen).toBe(125000);
});
test("re-import updates not duplicates", async () => { await importPriceCsv(csv, map); const r = await importPriceCsv(csv2, map); expect(r.updated).toBe(1); });
test("same repair, two grades, default warranties", async () => {
  await importPriceCsv("Jenama,Model,Repair,Gred,Harga,Kos\nApple,iPhone 13,Tukar skrin,OLED,650,420\nApple,iPhone 13,Tukar skrin,INCELL,250,120", {...map, grade:"Gred", cost:"Kos"});
  const items = await lookupPrices("Apple","iPhone 13");
  expect(items.map(i=>[i.grade,i.warrantyMonths])).toEqual(expect.arrayContaining([["OLED",3],["INCELL",1]]));
  expect(marginSen(items.find(i=>i.grade==="OLED")!)).toBe(23000);
});
test("bad price reported with row number", async () => expect((await importPriceCsv("...\nApple,X,Y,abc", map)).errors[0]).toEqual({ row: 2, message: "Harga tidak sah: abc" }));
```

- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement + `/harga` page (upload CSV, map columns, preview, import; table with inline edit; `price.edit` only). **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(price): price list import and lookup`.

---

### Task 9: Shared capture components

**Files:**
- Create: `src/components/PhotoCapture.tsx`, `src/components/PatternPad.tsx`, `src/components/SignaturePad.tsx`, `src/components/ImeiScanner.tsx`, `src/server/storage.ts`, `src/app/api/upload/route.ts`, `src/lib/resize-image.ts`
- Test: `tests/unit/resize-image.test.ts`, `tests/e2e/components.spec.ts` (test page `src/app/dev/komponen/page.tsx`, only when `NODE_ENV !== "production"`)

**Interfaces:**
- Produces:
  - `<PhotoCapture phase="BEFORE"|"AFTER"|"QUOTE" required={3} onChange={(keys: string[]) => void} />` — uses `<input type="file" accept="image/*" capture="environment">`, resizes client-side to longest edge ≤1600px JPEG q0.8, uploads to `/api/upload`, shows per-photo status `Memuat naik… / ✓ / Gagal — Cuba lagi`; only ✓ photos are in `keys`. Counter text `2/3 gambar`.
  - `<PatternPad onChange={(points: number[]) => void} />` (3×3 grid, matches paper form's 9 dots) and PIN/text toggle.
  - `<SignaturePad onChange={(pngDataUrl: string | null) => void} />`
  - `<ImeiScanner onResult={(imei: string) => void} />` — camera barcode scan via `@zxing/browser`; manual entry fallback; validates 15 digits + Luhn.
  - `storage.put(key: string, body: Buffer, contentType: string): Promise<void>`, `storage.signedUrl(key: string, seconds: number): Promise<string>`, `storage.delete(key: string)`; `FakeStorage` (in-memory) for tests.
  - `isValidImei(s: string): boolean` in `src/domain/imei.ts`.
  - `targetSize(w: number, h: number, max: number): { w: number; h: number }` in `resize-image.ts`.

- [ ] **Step 1: Write failing tests**

```ts
test("resize keeps ratio", () => { expect(targetSize(4032,3024,1600)).toEqual({w:1600,h:1200}); expect(targetSize(800,600,1600)).toEqual({w:800,h:600}); });
test("imei luhn", () => { expect(isValidImei("490154203237518")).toBe(true); expect(isValidImei("490154203237519")).toBe(false); });
```
e2e: on `/dev/komponen`, upload 3 fixture images where the route is forced to fail the 2nd (`?failSecond=1`) → counter shows `2/3 gambar` and a `Cuba lagi` button; tapping it → `3/3 gambar`.

- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(ui): photo, pattern, signature and IMEI capture components`.

---

### Task 10: Self check-in (customer) and counter confirmation (staff)

**Files:**
- Create: `src/app/daftar/page.tsx`, `src/app/daftar/actions.ts`, `src/app/(staff)/kaunter/page.tsx`, `src/app/(staff)/kaunter/[draftId]/page.tsx`, `src/app/(staff)/kaunter/actions.ts`, `src/content/terma.ts`
- Test: `tests/e2e/checkin.spec.ts`

**Interfaces:**
- Consumes: Tasks 2, 6, 8, 9.
- Produces: `submitCheckinDraft(form): Promise<{ draftId: string; queueNo: string }>` (queue number `A001`… daily, Ruling R2), `confirmCheckin(draftId: string, staffInput): Promise<{ ticketId: string; number: string }>`.
- Produces (OTP, `src/server/otp.ts` + `src/domain/otp.ts`): `interface OtpSender { sendCode(phone: string, code: string): Promise<void> }` with `FakeOtpSender` (Task 12 adds the WhatsApp implementation); `requestOtp(phone: string, now: Date): Promise<{ ok: true } | { ok: false; reason: string }>` — 6 random digits, stored hashed (`OtpCode{id,phone,codeHash,expiresAt,attempts,consumedAt?}`), expires after **5 minutes**, max **3 requests per phone per 15 minutes** (`"Terlalu banyak cubaan, cuba lagi sebentar"`); `verifyOtp(phone: string, code: string, now: Date): Promise<{ ok: true; sessionToken: string } | { ok: false; reason: string }>` — max **5 wrong attempts** per code then invalid (`"Kod tidak sah"`, `"Kod telah tamat tempoh"`); `sessionToken` is a short-lived (15 min) signed token that the check-in page must present to read the customer's profile; `maskName(name: string): string` → `"Ahmad Ali"` → `"A*** A***"`.

**Customer page `/daftar`** (opened from QR at counter or tablet in kiosk mode), steps:
1. Nombor telefon → if known, **no personal data is shown until verified**: show only masked greeting `Selamat kembali, A*** A***` (first letter of each word) and button **Hantar kod ke WhatsApp**. A 6-digit code is sent to that number (template `byfix_kod`, Authentication category); after the correct code: fields prefilled, active ticket warning `Anda sudah ada repair dalam proses: R-…`. Without the code (customer's only phone is the broken one): customer fills the form fresh, and the counter staff verifies identity face-to-face and links the draft to the existing customer on `/kaunter/[draftId]` (logged with `audit`, Task 18 — until Task 18 lands, write to a TODO-free `console`-less stub that Task 18 replaces). **No IC photo or IC number is collected.**
2. Nama, email (pilihan), alamat (pilihan); **Bagaimana anda mengetahui kami** (required if new).
3. Jenama → Model (from price list, plus "Lain-lain"); Masalah (multi-select: Skrin pecah, Bateri, Tak boleh cas, Masuk air, Tak menyala, Kamera, Speaker/Mic, Butang, Lain-lain); "Macam mana boleh rosak?" (text); "Pernah masuk air?" (Ya/Tidak/Tak pasti).
4. Nombor alternatif + hubungan (pilihan); "Saya benarkan kerja tambahan sehingga RM ___ tanpa dihubungi" (pilihan).
5. Password: "Repair ini mungkin perlukan password." Options: Lukis corak / PIN / Saya tak mahu beri (ujian dibuat depan saya semasa ambil). Samsung selected → show Maintenance Mode steps.
6. **Notis Privasi / Privacy Notice** (BM + English toggle, text in `src/content/notis-privasi.ts` with `NOTICE_VERSION`), checkbox **wajib** "Saya bersetuju data saya diproses untuk servis ini" and checkbox **pilihan** (unticked) "Saya mahu terima promosi Byfix melalui WhatsApp". Then caj diagnosis shown: `Caj diagnosis RM20 (pelanggan baru) / RM10 — dikecualikan jika anda meneruskan repair.`; T&C text from `src/content/terma.ts` (include privacy line "Byfix tidak akan membuka aplikasi, gambar atau mesej peribadi anda."; placeholder clauses marked `// TODO owner: polisi fon tak dituntut, syarat waranti` — owner to supply); tick + signature → submit → screen "Nombor giliran {n}. Sila tunggu di kaunter."

**Grade choice:** when a repair has several grades, the counter shows them side by side (e.g. `OLED · RM 650.00 · Jaminan 3 bulan` vs `Incell · RM 250.00 · Jaminan 1 bulan`); the customer's choice sets agreed price and warranty months; OWNER/MANAGER also see `Margin RM 230.00` per option, other roles never do.
**Counter `/kaunter`:** list of unconsumed drafts (newest first, auto-refresh 10s). `/kaunter/[draftId]`: shows customer answers; staff sets: price item (from `lookupPrices`) or "Selepas diagnosis"; technician (staff with TECHNICIAN); anggaran siap (date+time); warranty 1/3/6; deposit amount + method (Tunai/Kad/QR/Transfer); IMEI (scanner); condition checklist (Skrin, Butang, Kamera depan, Kamera belakang, Face ID/Cap jari, Speaker, Mic, Port cas, Badan/rangka — each OK/Rosak/Tak dapat diuji); **3 BEFORE photos**; submit disabled until 3 photos. On submit → `createTicket` → `onTicketEvent(DITERIMA)` → screen shows ticket number and "Tiket dihantar ke WhatsApp pelanggan".

- [ ] **Step 1a: Write failing OTP unit/DB tests**

```ts
test("mask name", () => expect(maskName("Muhamad Amir Azmi")).toBe("M*** A*** A***"));
test("code expires after 5 min", async () => { const t0 = new Date(); await requestOtp(p, t0); const code = fakeOtp.last(p);
  expect((await verifyOtp(p, code, new Date(t0.getTime()+5*60e3+1))).ok).toBe(false); });
test("4th request in 15 min refused", async () => { for (let i=0;i<3;i++) await requestOtp(p, now); expect((await requestOtp(p, now)).ok).toBe(false); });
test("6th wrong attempt invalidates even correct code", async () => { await requestOtp(p, now); const code = fakeOtp.last(p);
  for (let i=0;i<5;i++) await verifyOtp(p, "000000", now); expect((await verifyOtp(p, code, now)).ok).toBe(false); });
test("profile not readable without session token", async () => await expect(readCheckinProfile(p, null)).rejects.toThrow());
```

- [ ] **Step 1b:** Write e2e: returning phone on `/daftar` shows `Selamat kembali, A*** A***` and NOT the full name until the code (read from FakeOtpSender via a test-only route) is entered; then the name appears. New customer completes `/daftar` without source → blocked with `Sila pilih bagaimana anda mengetahui kami`; with source → queue screen. Counter opens draft, picks "Apple iPhone 13 · Tukar skrin RM 250.00", uploads 2 photos → `Simpan tiket` disabled; 3rd photo → enabled → ticket `R-YYMM-0001` shown and diagnosis-fee line reads `RM 20.00`. Same phone submits again → returning greeting + active-ticket warning, fee line `RM 10.00`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(checkin): customer self check-in and counter confirmation`.

---

### Task 11: Ticket board, ticket detail, extra-damage quote and approval

**Files:**
- Create: `src/app/(staff)/papan/page.tsx`, `src/app/(staff)/tiket/[id]/page.tsx`, `src/app/(staff)/tiket/[id]/actions.ts`, `src/server/quotes.ts`, `src/app/q/[token]/page.tsx`, `src/app/q/[token]/actions.ts`, `src/content/quote-templates.ts`
- Test: `tests/db/quotes.test.ts`, `tests/e2e/ticket-flow.spec.ts`

**Interfaces:**
- Consumes: Tasks 3, 4, 5, 6, 9; Task 12 `onTicketEvent` (stub that records events until Task 12 lands).
- Produces:
  - `createQuote(ticketId: string, staffId: string, input: { items: { label: string; priceSen: number }[]; mediaKeys: string[] }): Promise<Quote>` — if `!quoteNeedsCustomer` → auto-approved, ticket stays; else status → `MENUNGGU_KELULUSAN`, event `QUOTE_SENT`.
  - `decideQuote(token: string, decision: QuoteDecision, byPhone: string): Promise<{ changed: boolean; quote: Quote }>` — on SETUJU: ticket → `SEDANG_BAIKI` (or `TUNGGU_PART` if staff preset partsEta); on TOLAK: ticket → `DIAGNOSIS` with flag `extraRefused` for technician to decide continue-original or `TIDAK_DAPAT_DIBAIKI`; on NAK_BERCAKAP: staff alert on board.
  - `revealPassword(ticketId: string, staffId: string): Promise<DeviceSecret>` — `canViewPassword` else throws; writes `PasswordAccess`.
  - `recordPayment(ticketId: string, staffId: string, input: { method: "TUNAI"|"KAD"|"QR"|"TRANSFER"; amountSen: number; testedInFrontOfCustomer: boolean }): Promise<Ticket>` — amount must equal `finalChargeSen(...).balanceSen`; if ticket had no password, `testedInFrontOfCustomer` must be true (`"Uji fon di depan pelanggan dahulu"`); sets `warrantyEndsAt` when repair proceeded.

**Board `/papan`:** columns by status (Diterima, Diagnosis, Menunggu kelulusan, Tunggu part, Sedang baiki, QC, Siap diambil); cards show number, model, technician, ETA; red flag when ETA siap passed, parts ETA passed, quote unanswered ≥24h, or customer "Nak bercakap". Filter "Tiket saya".
**Ticket drawer:** tapping a board card opens a right-side `Drawer` (no page change) with quick actions **WhatsApp** (opens inbox conversation, Task 13) · **Panggil** (`tel:` primary; menu for alternate) · **Nota** (internal note → `TicketNote{id,ticketId,staffId,body,at}`, add model) · **Tukar status**, plus activity timeline (status events, notes, messages, quotes, overrides). Board filter chips: **Semua · Tiket saya · Lewat** (ETA siap/part passed, quote unanswered ≥24h) **· Nak bercakap**. The full page below opens from the drawer's "Buka penuh" link.
**Detail `/tiket/[id]`:** customer info + tags, problems, checklist, BEFORE/AFTER photos, status buttons (only legal next states; guard reason shown inline), parts ETA date picker on Tunggu part, "Lihat password" (logged; hidden after 30s), "Kerosakan tambahan" (template chips from `quote-templates.ts`: Bateri kembung, Connector cas rosak, Kesan air pada board, Skrin LCD rosak, Kamera rosak, Lain-lain; price per item; media capture), "Rekod bayaran" on SIAP_DIAMBIL showing breakdown from `finalChargeSen`, timeline of StatusEvents and messages (incl. failed ones, Task 12).
**Public `/q/[token]`:** when the technician attaches grade options (from the price list) to a quote, the customer picks one option card (grade, price, warranty) before SETUJU; the chosen grade's price and warranty apply to the ticket. Photos/video, items, `Harga asal RM… → Harga baru RM…`, buttons **SETUJU RM…**, **TOLAK — teruskan kerja asal sahaja**, **Nak bercakap dengan technician**; asks "Nombor anda" if not obvious (pre-filled from link param `?n=` which is the recipient phone, signed). Already decided → `Keputusan telah dibuat oleh {phone} pada {masa}`.

- [ ] **Step 1: Write failing tests**

```ts
test("auto-approved under customer limit", async () => {
  const t = await ticketWith({ autoApproveLimitSen: 10000 }); const q = await createQuote(t.id, techId, { items:[{label:"Bateri kembung",priceSen:8000}], mediaKeys:[] });
  expect(q.autoApproved).toBe(true); expect((await getTicket(t.id)).status).toBe("DIAGNOSIS");
});
test("double decision", async () => {
  const q = await quoteNeedingApproval();
  expect((await decideQuote(q.token,"SETUJU","60111")).changed).toBe(true);
  expect((await decideQuote(q.token,"TOLAK","60222")).changed).toBe(false);
  expect((await getTicket(q.ticketId)).status).toBe("SEDANG_BAIKI");
});
test("password reveal logged and refused for wrong tech", async () => { /* assigned tech ok → 1 PasswordAccess; other tech throws */ });
test("payment must match balance", async () => await expect(recordPayment(id, s, { method:"TUNAI", amountSen: 1, testedInFrontOfCustomer:true })).rejects.toThrow());
test("no-password ticket requires test in front of customer", async () => { /* throws "Uji fon di depan pelanggan dahulu" */ });
```
e2e: tap card on `/papan` → drawer opens, add Nota "Tunggu customer bawa charger" → appears in timeline; filter `Lewat` shows only overdue tickets. Tech moves ticket DITERIMA→DIAGNOSIS, adds quote RM80 → status Menunggu kelulusan; open `/q/[token]` in new context, tap SETUJU → ticket Sedang baiki; QC → Siap diambil blocked until 3 AFTER photos; record payment RM330 → Selesai; "Lihat password" no longer shown.

- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(ticket): board, detail, quotes approval and payment record`.

---

### Task 12: WhatsApp notifications

**Files:**
- Create: `src/server/whatsapp/client.ts`, `src/server/whatsapp/templates.ts`, `src/server/notifications.ts`
- Modify: `src/server/tickets.ts` (`onTicketEvent` → `notifyTicketEvent`), `src/app/(staff)/tiket/[id]/page.tsx` (failed message + Hantar semula)
- Test: `tests/db/notifications.test.ts`

**Interfaces:**
- Consumes: Task 4 `shouldNotify`, `recipients`; Task 6 `OutboundMessage`.
- Produces:
  - `interface WhatsAppClient { sendTemplate(to: string, name: string, lang: "ms", params: string[]): Promise<{ id: string }>; sendText(to: string, body: string): Promise<{ id: string }> }`; `CloudApiClient` (Graph API `POST /{WA_PHONE_NUMBER_ID}/messages`), `FakeWhatsAppClient` (records calls; can be set to throw).
  - `notifyTicketEvent(ticketId: string, e: NotifyEvent): Promise<OutboundMessage[]>` — no-op when `!shouldNotify(e)`; one message per recipient; failures saved as `FAILED` with error, never thrown.
  - `resendMessage(id: string): Promise<OutboundMessage>`
  - Templates (utility category, language `ms`) — names and params, submitted to Meta by owner:
    - `byfix_diterima` {nama, no_tiket, model, anggaran_siap, link_status}
    - `byfix_kelulusan` {no_tiket, model, harga_baru, link_kelulusan}
    - `byfix_kelulusan_ingat` {no_tiket, link_kelulusan}
    - `byfix_tunggu_part` {no_tiket, tarikh_anggaran, link_status}
    - `byfix_part_lewat` {no_tiket, link_status}
    - `byfix_siap` {no_tiket, model, baki, link_status}
    - `byfix_selesai` {no_tiket, jumlah, waranti_hingga, link_status, link_review}
    - `byfix_kod` (**Authentication** category) {kod} — and add `WhatsAppOtpSender implements OtpSender` (Task 10 interface) using it.
  - Links: `link_status = ${PUBLIC_BASE_URL}/t/${statusToken}`, `link_kelulusan = ${PUBLIC_BASE_URL}/q/${quoteToken}?n=${signedRecipient}`.

- [ ] **Step 1: Write failing tests**

```ts
test("DIAGNOSIS sends nothing", async () => expect(await notifyTicketEvent(id,{kind:"STATUS",to:"DIAGNOSIS"})).toHaveLength(0));
test("SIAP goes to primary and alternate", async () => {
  const msgs = await notifyTicketEvent(idWithAlt,{kind:"STATUS",to:"SIAP_DIAMBIL"});
  expect(msgs.map(m=>m.toPhone).sort()).toEqual(["60123456789","60139998888"]); expect(fake.calls[0].name).toBe("byfix_siap");
});
test("failure recorded, status change still succeeds", async () => {
  fake.failNext("invalid number");
  const t = await changeStatus(id,"SIAP_DIAMBIL",tech,v);
  expect(t.status).toBe("SIAP_DIAMBIL");
  expect((await messagesFor(id)).some(m => m.status==="FAILED" && m.error==="invalid number")).toBe(true);
});
test("selesai message includes review link", async () => { /* params contain GOOGLE_REVIEW_URL */ });
```

- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement; status change commits first, notifications sent after commit. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(whatsapp): ticket notifications with failure tracking`.

---

### Task 13: Shared WhatsApp inbox and closed-day auto-reply

**Files:**
- Create: `src/app/api/whatsapp/webhook/route.ts`, `src/server/inbox.ts`, `src/app/(staff)/inbox/page.tsx`, `src/app/(staff)/inbox/[conversationId]/page.tsx`
- Test: `tests/db/inbox.test.ts`

**Interfaces:**
- Consumes: Task 4 `isShopOpen`; Task 6 `activeTicketsForPhone`; Task 12 `WhatsAppClient`.
- Produces:
  - Webhook: `GET` verifies `hub.verify_token === WA_VERIFY_TOKEN`; `POST` verifies `X-Hub-Signature-256` with `WA_APP_SECRET` (reject 401 otherwise), stores inbound text as `InboxMessage IN`, updates `Conversation.lastInboundAt`, `unread++`, links `customerId` by phone; message status callbacks update `OutboundMessage.status`.
  - `handleInbound(phone: string, body: string, at: Date): Promise<{ autoReplied: boolean }>` — when `!isShopOpen(at)` and no auto-reply sent to this phone in last 12h: send text `Terima kasih kerana menghubungi Byfix. Kedai kini tutup dan kami akan membalas pada waktu operasi.` + for each active ticket `Status {no}: {label} — {link_status}`.
  - `assignConversation(id: string, staffId: string): Promise<void>` — fails with `Sedang dijawab oleh {nama}` if already assigned to someone else (manager/owner may take over with `force`).
  - `replyInConversation(id: string, staffId: string, body: string): Promise<InboxMessage>` — only within 24h of `lastInboundAt`, else error `Lebih 24 jam — hanya mesej templat dibenarkan` (UI then offers the ticket templates).
- UI: list of conversations (unread first, "Belum diambil" / "Saya" / "Semua" filter, assignee chip), chat pane, right sidebar with customer profile + active tickets (number, status, link). Alert badge in nav for `inbox.use` roles; polling every 10s.

- [ ] **Step 1: Write failing tests**

```ts
test("bad signature rejected", async () => expect((await postWebhook(payload, "sha256=bad")).status).toBe(401));
test("Friday auto-reply includes active ticket status, once per 12h", async () => {
  const fri = new Date("2026-12-11T15:00:00+08:00");
  expect((await handleInbound("60123456789","status fon saya?",fri)).autoReplied).toBe(true);
  expect(fake.calls.at(-1).body).toContain("R-2612-0001");
  expect((await handleInbound("60123456789","hello?",new Date(fri.getTime()+3600e3))).autoReplied).toBe(false);
});
test("no auto-reply when open", async () => expect((await handleInbound(p,"hi",new Date("2026-12-07T12:00:00+08:00"))).autoReplied).toBe(false));
test("assignment conflict", async () => { await assignConversation(c,"siti"); await expect(assignConversation(c,"mgr")).rejects.toThrow("Sedang dijawab oleh Siti"); });
test("24h window enforced", async () => { /* lastInboundAt 25h ago → throws */ });
```

- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(inbox): shared WhatsApp inbox and closed-hours auto-reply`.

---

### Task 14: Public ticket status page

**Files:**
- Create: `src/app/t/[token]/page.tsx`
- Test: `tests/e2e/status-page.spec.ts`

**Interfaces:**
- Consumes: Task 3 `STATUS_LABEL`; Task 9 `storage.signedUrl`.
- Produces: page showing Byfix header, ticket number, model, current status with progress steps (Diterima → Diagnosis → Sedang baiki → QC → Siap diambil → Selesai; Menunggu kelulusan / Tunggu part shown as callouts with link to quote or parts ETA), anggaran siap, BEFORE/AFTER photos (signed URLs, 10 min), amounts (agreed, approved extras, deposit, balance), warranty card when Selesai (`Jaminan {n} bulan · sah hingga {tarikh}`), shop phone 011-5894 9041 and address. Never shows password, IMEI in full (mask all but last 4), or staff notes. Unknown token → 404 `Tiket tidak dijumpai`. `noindex`.

- [ ] **Step 1:** Write e2e: valid token shows `R-2612-0001` and `Sedang baiki`; IMEI shown as `•••••••••••7518`; random token → `Tiket tidak dijumpai`; response has `X-Robots-Tag: noindex`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(public): customer ticket status page`.

---

### Task 15: CRM basics and search

**Files:**
- Create: `src/app/(staff)/pelanggan/page.tsx`, `src/app/(staff)/pelanggan/[id]/page.tsx`, `src/components/GlobalSearch.tsx`
- Modify: `src/app/(staff)/layout.tsx` (search box in header)
- Test: `tests/e2e/crm.spec.ts`

**Interfaces:**
- Consumes: Task 6 `searchTickets`, `Customer`.
- Produces: header search (phone / IMEI / ticket number → results list → open ticket or customer); customer list (search by name/phone, filter by tag and source); profile: contact, source, tags (add/remove: preset `VIP, Korporat, Pernah komplen` + free tag), devices (distinct brand/model/IMEI from tickets), ticket history with status and amounts, total spent (sum of `paymentSen` on Selesai), visit count. Tags show as chips on counter confirmation and ticket detail.

- [ ] **Step 1:** Write e2e: search `012-345 6789` → customer Ali with 2 tickets; add tag `VIP` → chip appears on that customer's open ticket detail; search by last ticket number opens ticket.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(crm): customer profiles, tags and global search`.

---

### Task 16: Scheduled jobs

**Files:**
- Create: `src/server/jobs.ts`, `src/app/api/jobs/route.ts`
- Test: `tests/db/jobs.test.ts`

**Interfaces:**
- Consumes: Task 4 `needsReminder`; Task 12 `notifyTicketEvent`; Task 9 `storage.delete`.
- Produces: `runJobs(now: Date): Promise<{ quoteReminders: number; partsLate: number; photosPurged: number }>`; `/api/jobs` POST guarded by `Authorization: Bearer ${JOBS_SECRET}` (add to `.env.example`), called every 15 min by the host's cron.
  - Quote reminders: `needsReminder` → `QUOTE_REMINDER`, set `remindedAt`.
  - Parts late: ticket in `TUNGGU_PART` with `partsEta < start of today` and no `PARTS_LATE` sent for that ETA → `PARTS_LATE` to customer + board flag.
  - Photo purge: tickets `SELESAI` with `warrantyEndsAt < now` (or `paidAt + 30 days` when no warranty) → delete photo objects + rows; keep ticket record.

- [ ] **Step 1: Write failing tests**

```ts
test("reminder sent once after 24h", async () => { expect((await runJobs(plus24h)).quoteReminders).toBe(1); expect((await runJobs(plus25h)).quoteReminders).toBe(0); });
test("parts late once per ETA", async () => { expect((await runJobs(dayAfterEta)).partsLate).toBe(1); expect((await runJobs(dayAfterEta)).partsLate).toBe(0); });
test("photos purged after warranty", async () => { expect((await runJobs(afterWarranty)).photosPurged).toBe(6); expect(fakeStorage.size).toBe(0); });
test("bad secret → 401", async () => expect((await postJobs("Bearer x")).status).toBe(401));
```

- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(jobs): quote reminders, parts-late alerts, photo retention`.

---

### Task 18: PDPA compliance tooling

**Files:**
- Create: `src/content/notis-privasi.ts`, `src/server/audit.ts`, `src/server/pdpa.ts`, `src/app/(staff)/pelanggan/[id]/data/page.tsx`, `src/app/(staff)/pdpa/page.tsx`, `docs/PDPA.md`
- Modify: `prisma/schema.prisma` (models below), Task 13 `handleInbound` (STOP keyword), Task 16 `runJobs` (anonymise)
- Test: `tests/db/pdpa.test.ts`

**Interfaces:**
- Consumes: Task 5 `can`; Task 6 `Customer`; Task 13 `handleInbound`; Task 16 `runJobs`.
- Produces:
  - Models: `Consent{id,customerId,kind SERVICE|MARKETING,granted Boolean,noticeVersion,source CHECKIN|STAFF|WHATSAPP_STOP,at}`, `AuditLog{id,staffId,action VIEW_CUSTOMER|EXPORT_CUSTOMER|REVEAL_PASSWORD|EDIT_CUSTOMER,targetId,at}`, `DataRequest{id,customerId,kind ACCESS|CORRECTION|WITHDRAW_MARKETING,receivedAt,completedAt?,staffId}`, `Incident{id,discoveredAt,description,affectedCount,significantHarm Boolean,commissionerNotifiedAt?,subjectsNotifiedAt?}`; `Customer.anonymisedAt?`.
  - `recordConsent(customerId: string, kind: "SERVICE"|"MARKETING", granted: boolean, source: ConsentSource): Promise<Consent>`; `hasMarketingConsent(customerId: string): Promise<boolean>` (latest record wins).
  - `audit(staffId: string, action: AuditAction, targetId: string): Promise<void>` — called by customer profile page, export, `revealPassword`.
  - `exportCustomerData(customerId: string, staffId: string): Promise<{ json: object; pdf: Buffer }>` — profile, tickets, consents, messages; excludes sealed secrets; requires `customer.export` (OWNER, MANAGER only — add to Task 5 matrix).
  - `anonymiseInactive(now: Date): Promise<number>` — customers with no ticket/message for 3 years: name→"Dianonimkan", phone→`anon-<id>`, email/address/alt phones cleared, tags cleared, photos deleted; tickets' amounts kept.
  - `incidentDeadlines(i: Incident): { commissionerBy: Date; subjectsBy: Date | null }` — `discoveredAt + 72h`; subjects by `commissionerNotifiedAt + 7 days`.
  - `/pdpa` page (OWNER): incidents with deadline countdown, data requests list, consent stats.
  - `docs/PDPA.md`: DPO (owner), list of data processors, retention table, breach response checklist.

- [ ] **Step 1: Write failing tests**

```ts
test("marketing consent defaults off, STOP withdraws", async () => {
  await recordConsent(c, "MARKETING", true, "CHECKIN"); expect(await hasMarketingConsent(c)).toBe(true);
  await handleInbound(phone, "STOP", openTime); expect(await hasMarketingConsent(c)).toBe(false);
});
test("export excludes password and is audited", async () => {
  const { json } = await exportCustomerData(c, ownerId);
  expect(JSON.stringify(json)).not.toContain("v1."); expect(await auditCount(ownerId, "EXPORT_CUSTOMER")).toBe(1);
});
test("social admin cannot export", async () => await expect(exportCustomerData(c, socialAdminId)).rejects.toThrow("Tiada akses"));
test("anonymise after 3 years inactive keeps amounts", async () => {
  expect(await anonymiseInactive(threeYearsAfterLastVisit)).toBe(1);
  const cu = await getCustomer(c); expect(cu.name).toBe("Dianonimkan"); expect(cu.email).toBeNull();
  expect((await ticketsOf(c))[0].paymentSen).toBe(33000);
});
test("incident deadlines", () => {
  const d = incidentDeadlines({ discoveredAt: new Date("2026-12-08T10:00:00+08:00"), commissionerNotifiedAt: new Date("2026-12-09T10:00:00+08:00") } as Incident);
  expect(d.commissionerBy.toISOString()).toBe(new Date("2026-12-11T10:00:00+08:00").toISOString());
  expect(d.subjectsBy!.toISOString()).toBe(new Date("2026-12-16T10:00:00+08:00").toISOString());
});
```

- [ ] **Step 2:** Run `npm run test:db -- pdpa` → FAIL. **Step 3:** Implement; wire `audit()` into profile view and `revealPassword` (replacing direct `PasswordAccess` writes or in addition). **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(pdpa): consent, audit log, data export, retention and incident tracking`.

---

### Task 19: Warnings and guarded override with reason

**Files:**
- Create: `src/domain/warnings.ts`, `src/server/overrides.ts`, `src/components/WarningModal.tsx`
- Modify: Task 6 `createTicket` / `changeStatus` (accept `override`), Task 10 counter page, Task 11 ticket page; schema: `Override{id,ticketId?,staffId,guard,reason,at}`
- Test: `tests/unit/warnings.test.ts`, `tests/db/overrides.test.ts`

**Interfaces:**
- Consumes: Task 3 `checkTransition`; Task 5 `can` (add action `guard.override`: OWNER, MANAGER); Task 18 `audit`.
- Produces:
  - `type Warning = { code: "PERNAH_KOMPLEN"|"CLAIM_BERULANG"|"KESAN_AIR"|"IMEI_PEMILIK_LAIN"|"TIKET_AKTIF"; message: string }`
  - `warningsFor(ctx: { customerTags: string[]; claimCountOnDevice: number; wasWet: boolean | null; imeiOtherOwnerPhones: string[]; activeTicketNumbers: string[] }): Warning[]` — messages: `Pelanggan bertag "Pernah komplen" — terangkan harga & terma dengan jelas`, `Peranti ini sudah {n} kali claim`, `Pelanggan kata fon pernah masuk air — risiko kerosakan tersembunyi`, `IMEI ini pernah didaftar oleh {masked phones} — sahkan pemilikan`, `Pelanggan ada tiket aktif: {numbers}`.
  - Warnings are **acknowledge-only** (staff taps `Faham`, acknowledgement stored on ticket `warningsAck Json`).
  - Hard guards from Task 3 (`Ambil 3 gambar SEBELUM/SELEPAS dahulu`) may be overridden only via `overrideGuard(input: { staffId: string; guard: string; reason: string; ticketId?: string }): Promise<Override>` — requires `guard.override` and `reason.trim().length >= 10` (`"Nyatakan sebab (sekurang-kurangnya 10 aksara)"`); writes `Override` + `audit`. `TUNGGU_PART` ETA, payment, password and pending-quote guards are **not** overridable.
  - `<WarningModal>`: red icon, message, for hard guards a reason textarea + **Override & teruskan** (manager/owner only) and **Batal**.

- [ ] **Step 1: Write failing tests**

```ts
test("imei other owner warns", () => expect(warningsFor({...base, imeiOtherOwnerPhones:["60199998888"]})[0].code).toBe("IMEI_PEMILIK_LAIN"));
test("no warnings for clean customer", () => expect(warningsFor(base)).toEqual([]));
test("technician cannot override", async () => await expect(overrideGuard({ staffId: techId, guard:"BEFORE_PHOTOS", reason:"fon mati total tak boleh snap" })).rejects.toThrow("Tiada akses"));
test("short reason rejected", async () => await expect(overrideGuard({ staffId: mgrId, guard:"BEFORE_PHOTOS", reason:"mati" })).rejects.toThrow("Nyatakan sebab"));
test("manager override lets ticket save with 1 photo and is logged", async () => {
  const o = await overrideGuard({ staffId: mgrId, guard:"BEFORE_PHOTOS", reason:"Fon mati total, hanya badan boleh digambar" });
  const t = await createTicket({ ...validInput, beforePhotoKeys:["a"], overrideId: o.id }, mgrId);
  expect(t.number).toMatch(/^R-/); expect(await auditCount(mgrId, "OVERRIDE_GUARD")).toBe(1);
});
test("payment guard not overridable", async () => await expect(overrideGuard({ staffId: mgrId, guard:"PAYMENT", reason:"pelanggan kawan baik owner" })).rejects.toThrow("Syarat ini tidak boleh di-override"));
```

- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement; add `OVERRIDE_GUARD` to `AuditAction`. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(guards): warnings and manager override with audited reason`.

---

### Task 20: "Hari ini" dashboard

**Files:**
- Create: `src/server/dashboard.ts`, `src/app/(staff)/page.tsx` (staff home)
- Test: `tests/db/dashboard.test.ts`, `tests/e2e/dashboard.spec.ts`

**Interfaces:**
- Consumes: Task 6 tickets; Task 4 `needsReminder`; Task 13 conversations.
- Produces: `todaySummary(now: Date, staffId: string): Promise<{ siapBelumDiambil: number; kelulusanBelumDijawab: number; partLewat: number; lepasAnggaranSiap: number; nakBercakap: number; inboxBelumDiambil: number; diterimaHariIni: number; selesaiHariIni: number }>`.
- Page: greeting `Selamat pagi/petang/malam, {nama} 👋` (by KL time) + one sentence listing only non-zero action counts, e.g. `4 fon siap belum diambil · 2 kelulusan belum dijawab · 1 part lewat`; each phrase links to `/papan?filter=…`. Below: KPI cards (Diterima hari ini, Selesai hari ini, Dalam proses, Inbox belum diambil). Fully dark theme; zero-state `Semua beres hari ini ✓`. `SOCIAL_ADMIN` sees only inbox items.

- [ ] **Step 1: Write failing tests**

```ts
test("counts overdue items", async () => {
  await seedTicket({ status:"SIAP_DIAMBIL" }); await seedTicket({ status:"TUNGGU_PART", partsEta: yesterday });
  const s = await todaySummary(now, mgrId); expect(s.siapBelumDiambil).toBe(1); expect(s.partLewat).toBe(1);
});
```
e2e: manager home shows `1 fon siap belum diambil`; clicking it opens `/papan?filter=siap` showing that ticket; with nothing pending shows `Semua beres hari ini ✓`.

- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(dashboard): today's action summary`.

---

### Task 21: Queue and in-shop TV display

**Files:**
- Create: `src/server/queue.ts`, `src/app/(staff)/kaunter/giliran/page.tsx`, `src/app/tv/page.tsx`
- Modify: Task 10 `submitCheckinDraft` (queue number from here), schema: `QueueEntry{id,number,draftId?,ticketId?,status MENUNGGU|DILAYAN|SELESAI,calledAt?,createdAt}`
- Test: `tests/db/queue.test.ts`, `tests/e2e/tv.spec.ts`

**Interfaces:**
- Consumes: Task 10 drafts; Task 6 tickets.
- Produces:
  - `issueQueueNumber(now: Date): Promise<QueueEntry>` — `A001` upward, resets daily (KL time).
  - `callNext(staffId: string): Promise<QueueEntry | null>` — oldest MENUNGGU → DILAYAN; previous DILAYAN → SELESAI.
  - `tvState(now: Date): Promise<{ serving: string | null; next: string[]; readyForPickup: string[]; avgWaitMin: number }>` — `next` max 3; `readyForPickup` = ticket numbers in `SIAP_DIAMBIL`, **numbers only, no names/models** (PDPA).
  - `/kaunter/giliran`: list + **Panggil seterusnya** button.
  - `/tv`: full-screen dark display (large red serving number, "Seterusnya", "Siap untuk diambil" list, clock), auto-refresh every 5s, protected by a long-lived device token in URL (`/tv?k=${TV_TOKEN}`, add to `.env.example`), plays a short chime when serving number changes.

- [ ] **Step 1: Write failing tests**

```ts
test("daily numbering", async () => { expect((await issueQueueNumber(day1)).number).toBe("A001"); expect((await issueQueueNumber(day1)).number).toBe("A002"); expect((await issueQueueNumber(day2)).number).toBe("A001"); });
test("callNext advances", async () => { await issueQueueNumber(now); await issueQueueNumber(now); expect((await callNext(s))!.number).toBe("A001"); expect((await callNext(s))!.number).toBe("A002"); expect((await tvState(now)).serving).toBe("A002"); });
test("tv shows no personal data", async () => { await seedTicket({ status:"SIAP_DIAMBIL", customerName:"Ali Bin Abu" }); expect(JSON.stringify(await tvState(now))).not.toContain("Ali"); });
```
e2e: `/tv` without valid `k` → 404; with `k` shows `A002` after counter presses `Panggil seterusnya` twice.

- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(queue): counter queue and in-shop TV display`.

---

### Task 17: Full-flow acceptance and deploy notes

**Files:**
- Create: `tests/e2e/full-flow.spec.ts`, `docs/DEPLOY.md`, `docs/WHATSAPP-TEMPLATES.md`

- [ ] **Step 1:** Write e2e covering one day at the shop with `FakeWhatsAppClient`: customer self check-in (queue `A001` appears on `/tv`) → counter calls next → counter confirms with 3 photos → WhatsApp `byfix_diterima` to primary + alternate → tech Diagnosis → quote RM80 → alternate number approves via link → Sedang baiki → QC → 3 AFTER photos → Siap diambil (`byfix_siap`) → payment recorded → Selesai (`byfix_selesai` with review link) → password gone → status page shows warranty card → customer profile shows total spent.
- [ ] **Step 2:** Run full suite `npm test && npm run test:db && npm run e2e -- --trace off` → all PASS.
- [ ] **Step 3:** Write `docs/WHATSAPP-TEMPLATES.md` (exact template names, category Utility, language `ms`, body text in BM with `{{1}}…` placeholders matching Task 12 params) and `docs/DEPLOY.md` (env vars, migrate, seed owner, cron for `/api/jobs`, Meta webhook URL `/api/whatsapp/webhook`, moving 011-5894 9041 to Cloud API after chat backup, printing the `/daftar` QR for the counter).
- [ ] **Step 4:** Commit `test: full-flow acceptance; docs: deploy and WhatsApp templates`.
