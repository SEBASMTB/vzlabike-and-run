import type { ReactNode } from "react";

// Contenido legal oficial de Venezuela Bike and Run (VBR), C.A.
// Fuente única compartida por las páginas /terminos y /privacidad
// y por los modales legales del footer. Sin referencias a terceros.

export type LegalSection = {
  heading?: string;
  body: ReactNode;
};

export type LegalDoc = {
  title: string;
  subtitle: string;
  intro: ReactNode;
  sections: LegalSection[];
};

const mailtoLink = (
  <a
    href="mailto:info@vzlabikeandrun.com"
    className="text-red-600 hover:underline"
  >
    info@vzlabikeandrun.com
  </a>
);

export const terminosDoc: LegalDoc = {
  title: "Términos de Servicio",
  subtitle: "VzlaBike and Run® — Venezuela Bike and Run, C.A.",
  intro: (
    <>
      Al utilizar este sitio web y los servicios de{" "}
      <strong>Venezuela Bike and Run (VBR)</strong>, el participante, el
      organizador y cualquier visitante aceptan los presentes Términos de
      Servicio. Si no está de acuerdo con ellos, por favor no utilice la
      plataforma.
    </>
  ),
  sections: [
    {
      heading: "1. Quiénes somos",
      body: (
        <>
          Venezuela Bike and Run es una empresa venezolana con más de 25 años
          de experiencia en cronometraje deportivo y organización de eventos en
          Venezuela y Colombia. Ofrecemos servicios de cronometraje
          electrónico, plataforma de inscripciones y resultados en línea{" "}
          <strong>VBRWorks®</strong>, y producción integral de eventos
          deportivos (running, ciclismo, MTB y triatlón).
        </>
      ),
    },
    {
      heading: "2. Servicios de la plataforma",
      body: (
        <>
          La plataforma VBRWorks® permite registrarse en línea para eventos
          deportivos, gestionar pagos, consultar resultados, tiempos y
          certificados digitales. VBR actúa como plataforma tecnológica de
          inscripción y cronometraje de cada evento; la responsabilidad
          deportiva, administrativa y legal de la organización corresponde al
          organizador de cada evento.
        </>
      ),
    },
    {
      heading: "3. Inscripciones y pagos",
      body: (
        <>
          Toda inscripción está sujeta a los términos, precios, fechas y
          políticas de cada evento publicado en su página oficial. Los montos
          se expresan en la moneda indicada en cada evento y, cuando aplique,
          se convierten a bolívares a la tasa oficial vigente (BCV) del día del
          pago.
        </>
      ),
    },
    {
      heading: "4. Reembolsos y transferencias",
      body: (
        <>
          Las inscripciones{" "}
          <strong>no son reembolsables ni transferibles</strong> a terceros,
          salvo causas naturales o fuerza mayor debidamente comprobadas y
          comunicadas antes del evento, a criterio del organizador. La
          suplantación de identidad o la transferencia de chip/dorsal pueden
          derivar en la descalificación del participante.
        </>
      ),
    },
    {
      heading: "5. Uso del sitio",
      body: (
        <>
          El usuario se compromete a proporcionar información veraz y completa,
          a no utilizar la plataforma para fines ilícitos y a respetar la
          propiedad intelectual de Venezuela Bike and Run y de sus aliados
          (logos, resultados, fotografías y contenido del sitio).
        </>
      ),
    },
    {
      heading: "6. Resultados",
      body: (
        <>
          Los tiempos oficiales son medidos por el sistema electrónico de
          cronometraje y publicados en la plataforma de resultados. Cualquier
          reclamo sobre resultados debe presentarse al organizador del evento
          dentro del plazo que este establezca.
        </>
      ),
    },
    {
      heading: "7. Cambios de estos términos",
      body: (
        <>
          VBR puede actualizar estos Términos de Servicio en cualquier momento.
          Los cambios se publican en esta página y aplican desde su publicación.
        </>
      ),
    },
    {
      heading: "8. Contacto",
      body: (
        <>
          Dudas sobre estos términos: {mailtoLink} · WhatsApp +58 412-016-2685
          · Caracas, Venezuela.
        </>
      ),
    },
  ],
};

export const privacidadDoc: LegalDoc = {
  title: "Política de Privacidad",
  subtitle: "VzlaBike and Run® — Venezuela Bike and Run, C.A.",
  intro: (
    <>
      En <strong>Venezuela Bike and Run (VBR)</strong> respetamos tu
      privacidad. Esta política explica qué datos personales recopilamos a
      través de la plataforma VBRWorks®, cómo los usamos y qué derechos tienes
      sobre ellos.
    </>
  ),
  sections: [
    {
      heading: "1. Datos que recopilamos",
      body: (
        <>
          Al inscribirte en un evento podemos solicitar: nombre completo,
          cédula o documento de identidad, fecha de nacimiento, correo
          electrónico, teléfono, contacto de emergencia, talla de franela,
          género, categoría, nacionalidad y, en eventos de ciclismo,
          información de emergencia médica. También procesamos el estado de tu
          pago y tu dorsal para la logística del evento.
        </>
      ),
    },
    {
      heading: "2. Para qué los usamos",
      body: (
        <>
          Utilizamos tus datos exclusivamente para: gestionar tu inscripción y
          pago, asignar tu dorsal y categoría, enviarte correos del proceso de
          inscripción (confirmación, aprobación y recordatorios del evento),
          publicar resultados y certificados con tu nombre y número de dorsal,
          y cumplir con requisitos de federaciones y seguros del evento.
        </>
      ),
    },
    {
      heading: "3. Con quién los compartimos",
      body: (
        <>
          No vendemos ni alquilamos tus datos. Solo se comparten con el
          organizador de cada evento al que te inscribes, con proveedores
          tecnológicos que nos apoyan (correo electrónico, procesamiento de
          pagos, cronometraje) y con las autoridades o federaciones cuando la
          normativa del evento lo exija.
        </>
      ),
    },
    {
      heading: "4. Publicación de resultados",
      body: (
        <>
          Los resultados deportivos (nombre, dorsal, categoría, tiempos y
          posición) son de carácter público y se publican en la plataforma de
          resultados y en redes sociales del evento. Si deseas la exclusión de
          algún dato personal de estas publicaciones, contáctanos y evaluaremos
          tu solicitud.
        </>
      ),
    },
    {
      heading: "5. Fotografías y videos",
      body: (
        <>
          Al participar en un evento autorizas de manera razonable la toma de
          fotografías y videos deportivos durante la competencia y su uso para
          la difusión del evento y de VBR, sin que ello implique pago alguno.
        </>
      ),
    },
    {
      heading: "6. Seguridad y conservación",
      body: (
        <>
          Aplicamos medidas técnicas y organizativas razonables para proteger
          tus datos. Los conservamos durante el tiempo necesario para las
          finalidades descritas y las obligaciones legales aplicables.
        </>
      ),
    },
    {
      heading: "7. Tus derechos",
      body: (
        <>
          Puedes solicitar acceso, rectificación o eliminación de tus datos
          personales escribiendo a {mailtoLink}. Atenderemos tu solicitud
          conforme a la legislación venezolana aplicable y a los plazos
          razonables de verificación.
        </>
      ),
    },
    {
      heading: "8. Contacto",
      body: (
        <>
          Responsable del tratamiento: Venezuela Bike and Run · Caracas,
          Venezuela · WhatsApp +58 412-016-2685.
        </>
      ),
    },
  ],
};

export type LegalKind = "terminos" | "privacidad";

export function getLegalDoc(kind: LegalKind): LegalDoc {
  return kind === "terminos" ? terminosDoc : privacidadDoc;
}
