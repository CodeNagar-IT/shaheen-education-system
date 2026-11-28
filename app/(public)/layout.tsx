import { SiteFooter } from "@/components/public/footer";
import { SiteHeader } from "@/components/public/header";
import { PublicPageTransition } from "@/components/three/spatial-motion";

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SiteHeader />
      <main className="min-h-screen">
        <PublicPageTransition>{children}</PublicPageTransition>
      </main>
      <SiteFooter />
    </>
  );
}
