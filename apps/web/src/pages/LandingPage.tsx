import { useEffect } from "react";
import "@/landing.css";
import { FAQSection } from "@/components/landing/FAQSection";
import { Footer } from "@/components/landing/Footer";
import { Header } from "@/components/landing/Header";
import { HeroSection } from "@/components/landing/HeroSection";
import { IsolationDemoSection } from "@/components/landing/IsolationDemoSection";
import { KnowFirstSection } from "@/components/landing/KnowFirstSection";
import { RolesSection } from "@/components/landing/RolesSection";
import { StepsSection } from "@/components/landing/StepsSection";

export default function LandingPage() {
  // The browser looks for the #section before React has drawn it.
  useEffect(() => {
    document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: "instant" });
  }, []);

  return (
    <div className="lp">
      <Header />
      <main id="main-content" tabIndex={-1}>
        <HeroSection />
        <StepsSection />
        <IsolationDemoSection />
        <RolesSection />
        <KnowFirstSection />
        <FAQSection />
      </main>
      <Footer />
    </div>
  );
}
