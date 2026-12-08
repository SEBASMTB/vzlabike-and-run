import type { Metadata } from "next";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";

export const metadata: Metadata = {
  title: "Términos de Servicio | VzlaBike and Run",
  description:
    "Términos de servicio de Venezuela Bike and Run: cronometraje deportivo, organización de eventos y plataforma de inscripciones VBRWorks.",
};

export default function TerminosPage() {
  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Header />
      <main className="flex-1 py-16 md:py-20">
        <article className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
          <h1 className="text-3xl md:text-4xl font-bold text-foreground mb-2">
            Términos de Servicio
          </h1>
          <p className="text-muted-foreground mb-8">
            VzlaBike and Run® — Venezuela Bike and Run, C.A.
          </p>

          <div className="space-y-6 text-muted-foreground leading-relaxed [&_h2]:text-xl [&_h2]:font-bold [&_h2]:text-foreground [&_h2]:mt-8 [&_h2]:mb-3 [&_strong]:text-foreground">
            <p>
              Al utilizar este sitio web y los servicios de{" "}
              <strong>Venezuela Bike and Run (VBR)</strong>, el participante, el
              organizador y cualquier visitante aceptan los presentes Términos
              de Servicio. Si no está de acuerdo con ellos, por favor no
              utilice la plataforma.
            </p>

            <h2>1. Quiénes somos</h2>
            <p>
              Venezuela Bike and Run es una empresa venezolana con más de 25
              años de experiencia en cronometraje deportivo y organización de
              eventos en Venezuela y Colombia. Ofrecemos servicios de
              cronometraje electrónico, plataforma de inscripciones y
              resultados en línea <strong>VBRWorks®</strong>, y producción
              integral de eventos deportivos (running, ciclismo, MTB y
              triatlón).
            </p>

            <h2>2. Servicios de la plataforma</h2>
            <p>
              La plataforma VBRWorks® permite registrarse en línea para
              eventos deportivos, gestionar pagos, consultar resultados,
              tiempos y certificados digitales. VBR actúa como plataforma
              tecnológica de inscripción y cronometraje de cada evento; la
              responsabilidad deportiva, administrativa y legal de la
              organización corresponde al organizador de cada evento.
            </p>

            <h2>3. Inscripciones y pagos</h2>
            <p>
              Toda inscripción está sujeta a los términos, precios, fechas y
              políticas de cada evento publicado en su página oficial. Los
              montos se expresan en la moneda indicada en cada evento y, cuando
              aplique, se convierten a bolívares a la tasa oficial vigente
              (BCV) del día del pago.
            </p>

            <h2>4. Reembolsos y transferencias</h2>
            <p>
              Las inscripciones <strong>no son reembolsables ni
              transferibles</strong> a terceros, salvo causas naturales o
              fuerza mayor debidamente comprobadas y comunicadas antes del
              evento, a criterio del organizador. La suplantación de identidad
              o la transferencia de chip/dorsal pueden derivar en la
              descalificación del participante.
            </p>

            <h2>5. Uso del sitio</h2>
            <p>
              El usuario se compromete a proporcionar información veraz y
              completa, a no utilizar la plataforma para fines ilícitos y a
              respetar la propiedad intelectual de Venezuela Bike and Run y de
              sus aliados (logos, resultados, fotografías y contenido del
              sitio).
            </p>

            <h2>6. Resultados</h2>
            <p>
              Los tiempos oficiales son medidos por el sistema electrónico de
              cronometraje y publicados en la plataforma de resultados. Cualquier
              reclamo sobre resultados debe presentarse al organizador del
              evento dentro del plazo que este establezca.
            </p>

            <h2>7. Cambios de estos términos</h2>
            <p>
              VBR puede actualizar estos Términos de Servicio en cualquier
              momento. Los cambios se publican en esta página y aplican desde
              su publicación.
            </p>

            <h2>8. Contacto</h2>
            <p>
              Dudas sobre estos términos:{" "}
              <a
                href="mailto:info@vzlabikeandrun.com"
                className="text-red-600 hover:underline"
              >
                info@vzlabikeandrun.com
              </a>{" "}
              · WhatsApp +58 412-016-2685 · Caracas, Venezuela.
            </p>
          </div>
        </article>
      </main>
      <Footer />
    </div>
  );
}
