import type { Metadata } from "next";
import dynamic from "next/dynamic";
import { DM_Sans, Playfair_Display } from "next/font/google";
import { Providers } from "@/components/providers";
import { school } from "@/lib/school";
import "./globals.css";

const EagleIntro = dynamic(
  () => import("@/components/three/eagle-intro").then((mod) => mod.EagleIntro),
  { ssr: false }
);

const dmSans = DM_Sans({
  subsets: ["latin"],
  variable: "--font-dm-sans",
});

const playfair = Playfair_Display({
  subsets: ["latin"],
  variable: "--font-playfair",
});

export const metadata: Metadata = {
  title: {
    default: `${school.name} | ${school.mainBranch.city}`,
    template: `%s | ${school.name}`,
  },
  description: `${school.tagline} Main campus at ${school.mainBranch.address}.`,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${dmSans.variable} ${playfair.variable} min-h-screen bg-slate-50 font-sans text-slate-900 antialiased transition-colors duration-200 dark:bg-[#060B18] dark:text-slate-100`}
      >
        <Providers>
          <EagleIntro />
          {children}
        </Providers>
      </body>
    </html>
  );
}
