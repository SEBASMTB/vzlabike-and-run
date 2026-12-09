import type { Metadata } from "next";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { privacidadDoc } from "@/lib/legal-content";

export const metadata: Metadata = {
  title: "Política de Privacidad | VzlaBike and Run",
  description:
    "Política de privacidad de Venezuela Bike and Run: tratamiento de datos personales de inscripciones, cronometraje y resultados deportivos.",
};

export default function PrivacidadPage() {
  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Header />
      <main className="flex-1 py-16 md:py-20">
        <article className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
          <h1 className="text-3xl md:text-4xl font-bold text-foreground mb-2">
            {privacidadDoc.title}
          </h1>
          <p className="text-muted-foreground mb-8">{privacidadDoc.subtitle}</p>

          <div className="space-y-6 text-muted-foreground leading-relaxed [&_h2]:text-xl [&_h2]:font-bold [&_h2]:text-foreground [&_h2]:mt-8 [&_h2]:mb-3 [&_strong]:text-foreground [&_a]:text-red-600 [&_a:hover]:underline">
            <p>{privacidadDoc.intro}</p>
            {privacidadDoc.sections.map((section, i) => (
              <div key={i}>
                {section.heading ? <h2>{section.heading}</h2> : null}
                <p>{section.body}</p>
              </div>
            ))}
          </div>
        </article>
      </main>
      <Footer />
    </div>
  );
}
