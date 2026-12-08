import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Byfix",
  description: "Sistem pembaikan telefon Byfix",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ms">
      <body className={`${geistSans.variable} ${geistMono.variable} antialiased min-h-screen`}>
        <header className="bg-byfix-black border-b border-byfix-border px-6 py-4">
          <span className="text-byfix-red text-xl font-bold tracking-widest">BYFIX</span>
        </header>
        <div className="p-6">{children}</div>
      </body>
    </html>
  );
}
