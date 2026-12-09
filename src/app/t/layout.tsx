import { BrandShell } from "@/components/BrandShell";

export default function Layout({ children }: { children: React.ReactNode }) {
  return <BrandShell>{children}</BrandShell>;
}
