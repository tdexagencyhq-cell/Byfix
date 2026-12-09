import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Byfix",
  description: "Sistem pembaikan telefon Byfix",
};

// Pengepala BYFIX dipasang oleh layout setiap kumpulan halaman (lihat BrandShell).
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ms">
      <body className="antialiased min-h-screen">{children}</body>
    </html>
  );
}
