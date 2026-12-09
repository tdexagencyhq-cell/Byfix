/** Header BYFIX + ruang kandungan. Dipasang oleh layout tiap kumpulan halaman (bukan root) supaya tiada pengepala berganda. */
export function BrandHeader() {
  return (
    <header className="bg-byfix-black border-b border-byfix-border px-6 py-4">
      <span className="text-byfix-red text-xl font-bold tracking-widest">BYFIX</span>
    </header>
  );
}

export function BrandShell({ children }: { children: React.ReactNode }) {
  return (
    <>
      <BrandHeader />
      <div className="p-6">{children}</div>
    </>
  );
}
