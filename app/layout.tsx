import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "MemoStale: find out-of-date AI notes",
  description:
    "Compare an AI assistant's saved notes with the new version of a contract, and see which notes and conclusions need another look.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
