import { useEffect, useState } from "react";
import "@/landing.css";
import { FAQSection } from "@/components/landing/FAQSection";
import { Footer } from "@/components/landing/Footer";
import { Header } from "@/components/landing/Header";
import { HeroSection } from "@/components/landing/HeroSection";
import { IsolationDemoSection } from "@/components/landing/IsolationDemoSection";
import { KnowFirstSection } from "@/components/landing/KnowFirstSection";
import { RolesSection } from "@/components/landing/RolesSection";
import { PageStage } from "@/components/landing/stage/PageStage";
import type { Stage } from "@/components/landing/stage/stage";
import { StepsSection } from "@/components/landing/StepsSection";

export default function LandingPage() {
  const [stage, setStage] = useState<Stage | null>(); // undefined while it loads

  // The browser looks for the #section before React has drawn it.
  useEffect(() => {
    document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: "instant" });
  }, []);

  return (
    <div className="lp">
      <PageStage onReady={setStage} />
      <Header stage={stage} />
      <main id="main-content" tabIndex={-1}>
        <HeroSection stage={stage} />
        <StepsSection />
        <IsolationDemoSection stage={stage} />
        <RolesSection />
        <KnowFirstSection />
        <FAQSection />
      </main>
      <Footer />
    </div>
  );
}
