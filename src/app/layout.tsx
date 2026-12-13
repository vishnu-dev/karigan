import type { Metadata, Viewport } from "next";
import { Newsreader, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-plus-jakarta",
  display: "swap",
});

const newsreader = Newsreader({
  subsets: ["latin"],
  style: ["normal", "italic"],
  variable: "--font-newsreader",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Karigan — Voice-First Work Assistant for Artisans",
  description:
    "Multilingual voice-first assistant for Indian artisan workshops: tailoring, carpentry, masonry, painting, and decoration.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: "/icon.svg",
    apple: "/icon.svg",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Karigan",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#FAF8F5",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${plusJakarta.variable} ${newsreader.variable}`}>
      <body className="h-dvh overflow-hidden bg-[#FAF8F5] text-[#18181B] flex justify-center selection:bg-sky-500/20 selection:text-[#18181B]">
        <div className="w-full max-w-2xl h-dvh overflow-hidden bg-[#FAF8F5] flex flex-col relative">
          {children}
        </div>
      </body>
    </html>
  );
}
