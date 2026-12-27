import "./globals.css";
import type { Metadata } from "next";
import { Google_Sans_Flex, Roboto } from "next/font/google";

const sans = Google_Sans_Flex({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-sans",
  display: "swap",
  adjustFontFallback: false,
});

const fallback = Roboto({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-fallback",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Shared-Expense Discovery Engine",
  description: "Add public posts about splitting expenses in India and see what gets in the way of settling.",
};

const themeScript = `try{if(localStorage.getItem("theme")==="light"){document.documentElement.dataset.theme="light";}}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${fallback.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
