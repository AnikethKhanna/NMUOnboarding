import type { Metadata } from "next";
import { connection } from "next/server";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "NMU Onboarding", template: "%s · NMU Onboarding" },
  description: "No More Under program onboarding management",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Render every page per request, so the Content-Security-Policy nonce from
  // src/proxy.ts is applied to all scripts (pre-built pages can't carry one).
  await connection();
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col font-sans">{children}</body>
    </html>
  );
}
