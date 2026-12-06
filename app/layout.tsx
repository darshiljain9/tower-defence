import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  description:
    "A polished endless 2D tower defense with a PixiJS/WebGL renderer and a framework-free TypeScript simulation.",
  title: "CORE LINE — Endless Tower Defense",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
