"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { LIMITS } from "@/domain/checkin";
import { updateProfileAction } from "../actions";

type Profile = { name: string; email: string | null; address: string | null };

/** Contact details; OWNER/MANAGER can correct name, email and address (audited). */
export function ProfileCard({ customerId, initial, phone, source, since, editable }: {
  customerId: string;
  initial: Profile;
  phone: string;
  source: string;
  since: string;
  editable: boolean;
}) {
  const [profile, setProfile] = useState(initial);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ name: initial.name, email: initial.email ?? "", address: initial.address ?? "" });
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    setError(null);
    const r = await updateProfileAction(customerId, form);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setProfile(r.profile);
    setEditing(false);
    setSaved(true);
  }

  return (
    <div className="space-y-1">
      <h2 className="mb-2 text-lg font-semibold">Hubungan</h2>
      {editing ? (
        <div className="space-y-3">
          <Input label="Nama" value={form.name} maxLength={LIMITS.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <Input label="E-mel" value={form.email} maxLength={LIMITS.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          <Input label="Alamat" value={form.address} maxLength={LIMITS.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
          <div className="flex gap-2">
            <Button disabled={busy} onClick={save}>Simpan profil</Button>
            <Button variant="secondary" disabled={busy} onClick={() => setEditing(false)}>Batal</Button>
          </div>
        </div>
      ) : (
        <>
          <p data-testid="profile-name">Nama: {profile.name}</p>
          <p>Telefon: {phone}</p>
          {profile.email && <p>E-mel: {profile.email}</p>}
          {profile.address && <p>Alamat: {profile.address}</p>}
          <p>Sumber: {source}</p>
          <p className="text-byfix-muted">Pelanggan sejak {since}</p>
          {editable && (
            <Button variant="secondary" className="mt-2" onClick={() => { setSaved(false); setForm({ name: profile.name, email: profile.email ?? "", address: profile.address ?? "" }); setEditing(true); }}>
              Betulkan profil
            </Button>
          )}
        </>
      )}
      {saved && <p role="status" className="text-byfix-success">Profil dikemas kini</p>}
      {error && <p role="alert" className="text-byfix-red">{error}</p>}
    </div>
  );
}
