import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["pdfkit"],
  experimental: { authInterrupts: true },
  async headers() {
    const noIndex = [
      { key: "X-Robots-Tag", value: "noindex" },
      { key: "Referrer-Policy", value: "no-referrer" },
    ];
    return [
      { source: "/tv", headers: noIndex },
      { source: "/api/tv/:path*", headers: noIndex },
      {
        source: "/t/:path*",
        headers: [
          { key: "X-Robots-Tag", value: "noindex" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
    ];
  },
};

export default nextConfig;
