import type { Metadata } from "next";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";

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
            Política de Privacidad
          </h1>
          <p className="text-muted-foreground mb-8">
            VzlaBike and Run® — Venezuela Bike and Run, C.A.
          </p>

          <div className="space-y-6 text-muted-foreground leading-relaxed [&_h2]:text-xl [&_h2]:font-bold [&_h2]:text-foreground [&_h2]:mt-8 [&_h2]:mb-3 [&_strong]:text-foreground">
            <p>
              En <strong>Venezuela Bike and Run (VBR)</strong> respetamos tu
              privacidad. Esta política explica qué datos personales
              recopilamos a través de la plataforma VBRWorks®, cómo los usamos
              y qué derechos tienes sobre ellos.
            </p>

            <h2>1. Datos que recopilamos</h2>
            <p>
              Al inscribirte en un evento podemos solicitar: nombre completo,
              cédula o documento de identidad, fecha de nacimiento, correo
              electrónico, teléfono, contacto de emergencia, talla de franela,
              género, categoría, nacionalidad y, en eventos de ciclismo,
              información de emergencia médica. También procesamos el estado de
              tu pago y tu dorsal para la logística del evento.
            </p>

            <h2>2. Para qué los usamos</h2>
            <p>
              Utilizamos tus datos exclusivamente para: gestionar tu
              inscripción y pago, asignar tu dorsal y categoría, enviarte
              correos del proceso de inscripción (confirmación, aprobación y
              recordatorios del evento), publicar resultados y certificados con
              tu nombre y número de dorsal, y cumplir con requisitos de
              federaciones y seguros del evento.
            </p>

            <h2>3. Con quién los compartimos</h2>
            <p>
              No vendemos ni alquilamos tus datos. Solo se comparten con el
              organizador de cada evento al que te inscribes, con proveedores
              tecnológicos que nos apoyan (correo electrónico, procesamiento de
              pagos, cronometraje) y con las autoridades o federaciones cuando
              la normativa del evento lo exija.
            </p>

            <h2>4. Publicación de resultados</h2>
            <p>
              Los resultados deportivos (nombre, dorsal, categoría, tiempos y
              posición) son de carácter público y se publican en la plataforma
              de resultados y en redes sociales del evento. Si deseas la
              exclusión de algún dato personal de estas publicaciones,
              contáctanos y evaluaremos tu solicitud.
            </p>

            <h2>5. Fotografías y videos</h2>
            <p>
              Al participar en un evento autorizas de manera razonable la
              toma de fotografías y videos deportivos durante la competencia y
              su uso para la difusión del evento y de VBR, sin que ello
              implique pago alguno.
            </p>

            <h2>6. Seguridad y conservación</h2>
            <p>
              Aplicamos medidas técnicas y organizativas razonables para
              proteger tus datos. Los conservamos durante el tiempo necesario
              para las finalidades descritas y las obligaciones legales
              aplicables.
            </p>

            <h2>7. Tus derechos</h2>
            <p>
              Puedes solicitar acceso, rectificación o eliminación de tus
              datos personales escribiendo a{" "}
              <a
                href="mailto:info@vzlabikeandrun.com"
                className="text-red-600 hover:underline"
              >
                info@vzlabikeandrun.com
              </a>
              . Atenderemos tu solicitud conforme a la legislación venezolana
              aplicable y a los plazos razonables de verificación.
            </p>

            <h2>8. Contacto</h2>
            <p>
              Responsable del tratamiento: Venezuela Bike and Run · Caracas,
              Venezuela · WhatsApp +58 412-016-2685.
            </p>
          </div>
        </article>
      </main>
      <Footer />
    </div>
  );
}
