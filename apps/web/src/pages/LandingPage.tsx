import "@/landing.css";
import { Header } from "@/components/landing/Header";
import { HeroSection } from "@/components/landing/HeroSection";
import { MarqueeSection, PlansSection, ShowcaseSection } from "@/components/landing/TemplateSections";
import { CoreValueSection, TrustSection } from "@/components/landing/CoreTrustSections";
import { StepsSection } from "@/components/landing/StepsSection";
import { IsolationDemoSection } from "@/components/landing/IsolationDemoSection";
import { FAQSection } from "@/components/landing/FAQSection";
import { CTABanner } from "@/components/landing/CTABanner";
import { Footer } from "@/components/landing/Footer";

export default function LandingPage() {
  return <div className="lp min-h-screen bg-white text-[#16152a]"><Header /><main id="main-content" tabIndex={-1}><HeroSection /><MarqueeSection /><CoreValueSection /><ShowcaseSection /><StepsSection /><PlansSection /><TrustSection /><IsolationDemoSection /><FAQSection /><CTABanner /></main><Footer /></div>;
}
