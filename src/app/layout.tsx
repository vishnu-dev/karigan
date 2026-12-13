import type { Metadata, Viewport } from "next";
import "./globals.css";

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
  themeColor: "#1e1b4b",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="h-dvh overflow-hidden flex justify-center bg-[#e7e0d4]">
        <div className="w-full max-w-[460px] md:max-w-[680px] h-dvh overflow-hidden bg-[#faf7f2] shadow-2xl flex flex-col relative">
          {children}
        </div>
      </body>
    </html>
  );
}
