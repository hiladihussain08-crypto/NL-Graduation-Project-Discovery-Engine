import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Shared-Expense Discovery Engine",
  description: "Tag public conversations about splitting expenses and find what keeps balances open.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
