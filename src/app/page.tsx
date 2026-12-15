import { Header } from "@/components/Header";
import { ResultsBanner } from "@/components/ResultsBanner";
import { HeroSection } from "@/components/HeroSection";
import { ChristmasGreeting } from "@/components/ChristmasGreeting";
import { FeaturesSection } from "@/components/FeaturesSection";
import { EventsSection } from "@/components/EventsSection";
import { ServicesSection } from "@/components/ServicesSection";
import { MonitorLiveSection } from "@/components/MonitorLiveSection";
import { PlatformSection } from "@/components/PlatformSection";
import { ClientsSection } from "@/components/ClientsSection";
import { ContactSection } from "@/components/ContactSection";
import { Footer } from "@/components/Footer";
import { WhatsAppButton } from "@/components/WhatsAppButton";
import { ResultsFloatingButton } from "@/components/ResultsFloatingButton";

export default function Home() {
  return (
    <div className="min-h-screen flex flex-col">
      <ResultsBanner />
      <Header />
      <main className="flex-1">
        <HeroSection />
        {/* Saludo navideño sutil (se apaga solo o con seasonal.ts en enero) */}
        <ChristmasGreeting />
        <FeaturesSection />
        <EventsSection />
        <ServicesSection />
        <MonitorLiveSection />
        <PlatformSection />
        <ClientsSection />
        <ContactSection />
      </main>
      <Footer />
      <ResultsFloatingButton />
      <WhatsAppButton />
    </div>
  );
}
