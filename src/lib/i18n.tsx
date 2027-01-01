"use client";

/**
 * i18n ligero de Venezuela Bike and Run — Español / Inglés.
 *
 * - LanguageProvider vive en src/app/layout.tsx y cubre TODO el sitio, así el
 *   Header/Footer compartidos y todas las secciones de la landing leen el idioma.
 * - Persistencia en localStorage ("vbr-lang") + actualización de <html lang>.
 * - Hydration-safe: el servidor y el primer render son ESPAÑOL; si el usuario
 *   guardó inglés, el cambio ocurre después de montar (sin mismatch).
 * - t("clave") busca STR[clave][idioma] y cae al español si la clave no existe,
 *   de modo que un texto faltante jamás rompe la página.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

export type Lang = "es" | "en";

type Entry = { es: string; en: string };

export const STR: Record<string, Entry> = {
  // ─── Header / navegación ────────────────────────────────────────────────
  "nav.inicio": { es: "Inicio", en: "Home" },
  "nav.nosotros": { es: "Nosotros", en: "About Us" },
  "nav.servicios": { es: "Servicios", en: "Services" },
  "nav.eventos": { es: "Eventos", en: "Events" },
  "nav.tienda": { es: "Tienda", en: "Store" },
  "nav.soluciones": { es: "Soluciones", en: "Solutions" },
  "nav.resultados": { es: "Resultados", en: "Results" },
  "nav.contacto": { es: "Contacto", en: "Contact" },
  "nav.iniciarSesion": { es: "Iniciar Sesión", en: "Sign In" },
  "nav.registrarse": { es: "Registrarse", en: "Sign Up" },
  "nav.miPerfil": { es: "Mi Perfil", en: "My Profile" },
  "nav.misInscripciones": { es: "Mis Inscripciones", en: "My Registrations" },
  "nav.cerrarSesion": { es: "Cerrar sesión", en: "Sign Out" },
  "nav.solicitarPresupuesto": { es: "Solicitar Presupuesto", en: "Request a Quote" },
  "nav.toggleIdioma": { es: "Cambiar a inglés", en: "Cambiar a español" },

  // ─── TopBar ─────────────────────────────────────────────────────────────
  "topbar.ubicacion": { es: "Mérida, Venezuela", en: "Merida, Venezuela" },

  // ─── Hero ───────────────────────────────────────────────────────────────
  "hero.h1": { es: "25 Años", en: "25 Years" },
  "hero.h1.resto": { es: "de Experiencia", en: "of Experience" },
  "hero.subtitulo": {
    es: "Soluciones Integrales en Ingeniería de Eventos y Cronometraje Deportivo",
    en: "Integral Solutions in Event Engineering and Sports Timing",
  },
  "hero.parrafo": {
    es: "En Venezuela Bike & Run, no solo medimos el tiempo; diseñamos experiencias competitivas de clase mundial. Ofrecemos una gestión integral de 360°, acompañando a organizadores y marcas desde la concepción de la idea hasta la publicación del último resultado.",
    en: "At Venezuela Bike & Run, we don't just measure time; we design world-class competitive experiences. We offer comprehensive 360° management, supporting organizers and brands from the initial idea to the publication of the last result.",
  },
  "hero.plataforma.titulo": {
    es: "La Mejor Plataforma de Resultados de Venezuela",
    en: "The Best Results Platform in Venezuela",
  },
  "hero.plataforma.texto": {
    es: "Consulta resultados en tiempo real, tiempos parciales, clasificaciones por categoría y mucho más. No existe otra plataforma igual en el país.",
    en: "Check real-time results, split times, category standings and much more. There is no other platform like it in the country.",
  },
  "hero.plataforma.boton": { es: "Ver Resultados", en: "View Results" },
  "hero.tiempoReal": { es: "Tiempo Real", en: "Real Time" },
  "hero.estadisticas": { es: "Estadísticas", en: "Statistics" },
  "hero.eventosOrganizados": { es: "Eventos Organizados", en: "Events Organized" },
  "hero.participantes": { es: "Participantes", en: "Participants" },
  "hero.aniosExperiencia": { es: "Años de Experiencia", en: "Years of Experience" },
  "hero.soporteTecnico": { es: "Soporte Técnico", en: "Technical Support" },
  "hero.proximoEvento": {
    es: "Próximo evento destacado:",
    en: "Next featured event:",
  },
  "hero.verProximos": { es: "Ver Próximos Eventos", en: "See Upcoming Events" },

  // ─── ¿Por qué elegirnos? ────────────────────────────────────────────────
  "features.ficha": {
    es: "// Ficha técnica — Sistema de cronometraje",
    en: "// Technical sheet — Timing system",
  },
  "features.subtitulo": {
    es: "25 años de experiencia nos han llevado a ser líderes en cronometraje deportivo y organización de eventos en Venezuela y Colombia. Esa pasión por el deporte nos impulsa a superarnos cada día.",
    en: "25 years of experience have made us leaders in sports timing and event organization in Venezuela and Colombia. That passion for sports drives us to improve every day.",
  },
  "features.experiencia.titulo": { es: "Experiencia Organizativa", en: "Organizational Experience" },
  "features.experiencia.spec": {
    es: "TRACK RECORD · 25+ AÑOS · 600+ EVENTOS",
    en: "TRACK RECORD · 25+ YEARS · 600+ EVENTS",
  },
  "features.experiencia.desc": {
    es: "Más de 25 años organizando eventos deportivos de primer nivel en Venezuela y Colombia. Cada carrera es una experiencia perfecta.",
    en: "Over 25 years organizing top-level sporting events in Venezuela and Colombia. Every race is a perfect experience.",
  },
  "features.creatividad.titulo": { es: "Creatividad", en: "Creativity" },
  "features.creatividad.spec": {
    es: "OUTPUT · EXPERIENCIAS A MEDIDA",
    en: "OUTPUT · TAILORED EXPERIENCES",
  },
  "features.creatividad.desc": {
    es: "Diseñamos experiencias únicas y memorables que destacan tu evento entre los demás. Innovación en cada detalle.",
    en: "We design unique and memorable experiences that make your event stand out. Innovation in every detail.",
  },
  "features.innovacion.titulo": { es: "Innovación Tecnológica", en: "Technological Innovation" },
  "features.innovacion.spec": {
    es: "CHIP RFID · RF 13.56 MHz · LIVE",
    en: "RFID CHIP · RF 13.56 MHz · LIVE",
  },
  "features.innovacion.desc": {
    es: "Utilizamos la tecnología más avanzada en cronometraje y gestión de eventos para garantizar precisión total.",
    en: "We use the most advanced timing and event management technology to guarantee total accuracy.",
  },
  "features.milimetro.titulo": { es: "Organización al Milímetro", en: "Millimeter-Perfect Organization" },
  "features.milimetro.spec": {
    es: "TOLERANCIA · ±0.1 s · FOTO-FINISH",
    en: "TOLERANCE · ±0.1 s · PHOTO-FINISH",
  },
  "features.milimetro.desc": {
    es: "Cada aspecto del evento está planificado con precisión milimétrica. Desde la salida hasta los resultados finales.",
    en: "Every aspect of the event is planned with millimeter precision. From the start line to the final results.",
  },
  "features.adaptabilidad.titulo": { es: "Adaptabilidad", en: "Adaptability" },
  "features.adaptabilidad.spec": {
    es: "MODOS · RUNNING / MTB / TRIATLÓN / VIRTUAL",
    en: "MODES · RUNNING / MTB / TRIATHLON / VIRTUAL",
  },
  "features.adaptabilidad.desc": {
    es: "Nos adaptamos a cualquier tipo de evento y modalidad: carreras, triatlones, MTB, ciclismo, virtuales y más.",
    en: "We adapt to any type of event and discipline: races, triathlons, MTB, cycling, virtual events and more.",
  },
  "features.compromiso.titulo": { es: "Compromiso Total", en: "Total Commitment" },
  "features.compromiso.spec": {
    es: "SLA · SOPORTE DE SALIDA A META",
    en: "SLA · START-TO-FINISH SUPPORT",
  },
  "features.compromiso.desc": {
    es: "Nuestro compromiso es con la excelencia. Trabajamos incansablemente para superar las expectativas de cada cliente.",
    en: "Our commitment is to excellence. We work tirelessly to exceed every client's expectations.",
  },

  // ─── Próximos eventos ───────────────────────────────────────────────────
  "eventos.titulo": { es: "Próximos Eventos", en: "Upcoming Events" },
  "eventos.subtitulo": {
    es: "No te pierdas los eventos deportivos más emocionantes de Venezuela. Inscríbete ahora y vive la experiencia.",
    en: "Don't miss the most exciting sporting events in Venezuela. Sign up now and live the experience.",
  },
  "eventos.verTodos": { es: "Ver Todos los Eventos", en: "View All Events" },
  "eventcard.destacado": { es: "Destacado", en: "Featured" },
  "eventcard.finalizado": { es: "Finalizado", en: "Finished" },
  "eventcard.finalizadoAviso": {
    es: "Evento finalizado — consulta los resultados",
    en: "Event finished — check the results",
  },
  "eventcard.desde": { es: "Desde", en: "From" },
  "eventcard.inscribirme": { es: "Inscribirme", en: "Register" },
  "eventcard.verEvento": { es: "Ver Evento", en: "View Event" },

  // ─── Bolívares (tasa BCV) ───────────────────────────────────────────
  // Línea «≈ Bs. X» bajo el precio de las tarjetas y de la ficha del evento
  "bcv.tasaDia": { es: "tasa BCV del día", en: "BCV daily rate" },
  "bcv.referencia": { es: "referencia", en: "reference" },
  "countdown.dias": { es: "Días", en: "Days" },
  "countdown.horas": { es: "Horas", en: "Hours" },
  "countdown.min": { es: "Min", en: "Min" },
  "countdown.seg": { es: "Seg", en: "Sec" },

  // ─── Servicios ──────────────────────────────────────────────────────────
  "servicios.titulo": { es: "Nuestros Servicios", en: "Our Services" },
  "servicios.subtitulo": {
    es: "Ofrecemos soluciones integrales para la gestión y cronometraje de eventos deportivos.",
    en: "We offer comprehensive solutions for sports event management and timing.",
  },
  // Ecosistema de cronometraje (ilustración isométrica de la portada)
  "servicios.ecosistema.badge": {
    es: "Nuestro ecosistema en pista",
    en: "Our on-course ecosystem",
  },
  "servicios.ecosistema.alt": {
    es: "Ilustración isométrica del ecosistema de cronometraje de VzlaBike and Run: arcos de salida y meta, alfombras azules IPICO Sport, registro digital con dorsal, pantalla de tiempos en vivo, mapa GPS de ruta, podio, zona de transición de triatlón y sendero de trail",
    en: "Isometric illustration of the VzlaBike and Run timing ecosystem: start and finish arches, blue IPICO Sport timing mats, digital bib check-in, live timing screen, GPS route map, podium, triathlon transition zone and trail path",
  },
  "servicios.ecosistema.disciplinas": {
    es: "Running · Ciclismo de Ruta · MTB · Triatlón · Trail / Trekking",
    en: "Running · Road Cycling · MTB · Triathlon · Trail / Trekking",
  },
  // CTA del cotizador «Cotiza tu Evento» (/cotizar)
  "servicios.cotizar.titulo": { es: "¿Organizas un evento?", en: "Organizing an event?" },
  "servicios.cotizar.sub": {
    es: "Arma tu presupuesto en 4 pasos con nuestro cotizador interactivo — sin montos automáticos: propuesta formal a la medida por WhatsApp o correo.",
    en: "Build your quote in 4 steps with our interactive configurator — no automatic pricing: a formal, tailored proposal via WhatsApp or email.",
  },
  "servicios.cotizar.cta": { es: "Cotiza tu Evento", en: "Quote your Event" },
  "servicios.cronometraje.titulo": { es: "Cronometraje de Eventos", en: "Event Timing" },
  "servicios.cronometraje.desc": {
    es: "Sistema de cronometraje de alta precisión con tecnología RFID para resultados exactos, bajo los estándares de World Athletics (running) y World Triathlon (triatlón).",
    en: "High-precision RFID timing system for exact results, under World Athletics (running) and World Triathlon (triathlon) standards.",
  },
  "servicios.tiempoReal.titulo": { es: "Resultados en Tiempo Real", en: "Real-Time Results" },
  "servicios.tiempoReal.desc": {
    es: "Publicación instantánea de resultados en línea durante el desarrollo del evento.",
    en: "Instant online publication of results during the event.",
  },
  "servicios.parciales.titulo": { es: "Tiempos Parciales", en: "Split Times" },
  "servicios.parciales.desc": {
    es: "Registros de tiempos intermedios en puntos clave del recorrido.",
    en: "Intermediate time records at key points along the course.",
  },
  "servicios.tracking.titulo": { es: "Seguimiento de Atletas", en: "Athlete Tracking" },
  "servicios.tracking.desc": {
    es: "Tracking en vivo de cada participante a lo largo del recorrido.",
    en: "Live tracking of every participant along the course.",
  },
  "servicios.redes.titulo": { es: "Actualizaciones en Redes Sociales", en: "Social Media Updates" },
  "servicios.redes.desc": {
    es: "Publicación automática de resultados y highlights en redes sociales.",
    en: "Automatic publication of results and highlights on social media.",
  },
  "servicios.pagina.titulo": { es: "Página de Resultados Personalizada", en: "Custom Results Page" },
  "servicios.pagina.desc": {
    es: "Página web dedicada al evento con resultados, fotos y estadísticas.",
    en: "Dedicated event web page with results, photos and statistics.",
  },
  "servicios.aval": {
    es: "Cronometraje con aval y estándares de referencia:",
    en: "Timing with endorsement and reference standards:",
  },
  "servicios.aval.running": { es: "World Athletics — Running", en: "World Athletics — Running" },
  "servicios.aval.triatlon": { es: "World Triathlon — Triatlón", en: "World Triathlon — Triathlon" },
  "equipamiento.titulo": { es: "Equipamiento y Productos", en: "Equipment and Products" },
  "equipamiento.subtitulo": {
    es: "Tecnología de vanguardia para garantizar la mejor experiencia en cronometraje deportivo.",
    en: "State-of-the-art technology to guarantee the best sports timing experience.",
  },
  "equipamiento.tagMulti.titulo": { es: "TAG Multisport", en: "Multisport TAG" },
  "equipamiento.tagMulti.desc": {
    es: "Chip RFID diseñado para triatlón y carreras. Resistente al agua y de alta durabilidad.",
    en: "RFID chip designed for triathlon and races. Water-resistant and highly durable.",
  },
  "equipamiento.tagMulti.badge": { es: "Triatlón / Carrera", en: "Triathlon / Race" },
  "equipamiento.tagRoad.titulo": { es: "TAG Road-MTB", en: "Road-MTB TAG" },
  "equipamiento.tagRoad.desc": {
    es: "Chip especial para ciclismo. Montaje seguro en la bicicleta con máxima precisión.",
    en: "Special chip for cycling. Secure mounting on the bike with maximum accuracy.",
  },
  "equipamiento.tagRoad.badge": { es: "Ciclismo", en: "Cycling" },
  "equipamiento.shoeTag.titulo": { es: "Custom Shoe Tag", en: "Custom Shoe Tag" },
  "equipamiento.shoeTag.desc": {
    es: "TAG personalizado para calzado deportivo. Cómodo y fácil de colocar.",
    en: "Custom TAG for sports shoes. Comfortable and easy to attach.",
  },
  "equipamiento.shoeTag.badge": { es: "Running", en: "Running" },
  "equipamiento.vbrworks.titulo": { es: "VBRWorks Platform", en: "VBRWorks Platform" },
  "equipamiento.vbrworks.desc": {
    es: "Plataforma integral de gestión de eventos. Inscripciones, resultados y más.",
    en: "Comprehensive event management platform. Registrations, results and more.",
  },
  "equipamiento.vbrworks.badge": { es: "Software", en: "Software" },

  // ─── Soluciones y Suministros (/soluciones) ─────────────────────────
  "soluciones.hero.badge": { es: "Soluciones y Suministros", en: "Solutions & Supplies" },
  "soluciones.hero.titulo": {
    es: "Soluciones y suministros para tu evento",
    en: "Solutions and supplies for your event",
  },
  "soluciones.hero.sub": {
    es: "De la alfombra de cronometraje hasta la última medalla: operamos y fabricamos lo que tu evento necesita. Míralo aplicado a tu disciplina y solicítalo directamente en tu cotización.",
    en: "From the timing mat to the last medal: we operate and manufacture what your event needs. See it applied to your discipline and request it directly in your quote.",
  },
  "soluciones.fabrica.badge": {
    es: "Fabricación directa — sin intermediarios",
    en: "Direct manufacturing — no middlemen",
  },
  "soluciones.fabrica.desc": {
    es: "Medallas, trofeos, dorsales y franelas producidos por nosotros: mejor precio, control de calidad y plazos cumplidos.",
    en: "Medals, trophies, bibs and jerseys produced by us: better prices, quality control and deadlines we keep.",
  },
  "soluciones.cta.cotizar": { es: "Cotiza tu evento", en: "Quote your event" },
  "soluciones.cta.solicitar": {
    es: "Solicitar en cotización",
    en: "Request in your quote",
  },

  "soluciones.ejemplos.titulo": { es: "Ejemplos de eventos", en: "Event examples" },
  "soluciones.ejemplos.sub": {
    es: "Cómo montamos el cronometraje en cada disciplina — alfombras azules IPICO Sport, splits y condiciones reales de montaje.",
    en: "How we set up timing for each discipline — blue IPICO Sport mats, splits and real-world mounting conditions.",
  },
  "soluciones.ejemplo.calle.nombre": { es: "Running / Calle", en: "Road Running" },
  "soluciones.ejemplo.calle.d1": {
    es: "Alfombras azules IPICO Sport en salida y meta.",
    en: "Blue IPICO Sport mats at start and finish.",
  },
  "soluciones.ejemplo.calle.d2": {
    es: "Splits intermedios opcionales en los kilómetros clave.",
    en: "Optional intermediate splits at key kilometers.",
  },
  "soluciones.ejemplo.calle.d3": {
    es: "Montaje en avenida cerrada o circuito urbano: banda estrecha y alto flujo de atletas.",
    en: "Setup on closed avenues or urban loops: narrow band and high athlete flow.",
  },
  "soluciones.ejemplo.calle.d4": {
    es: "Chip en el zapato: nunca pegado al dorsal ni al número.",
    en: "Chip on the shoe: never stuck to the bib or race number.",
  },
  "soluciones.ejemplo.mtb.nombre": { es: "MTB (Montaña)", en: "MTB (Mountain)" },
  "soluciones.ejemplo.mtb.d1": {
    es: "Chip pegado detrás de una placa de PVC: aguanta lodo y lavadas.",
    en: "Chip attached behind a PVC plate: handles mud and washing.",
  },
  "soluciones.ejemplo.mtb.d2": {
    es: "Splits en puntos de abastecimiento o subidas clave.",
    en: "Splits at aid stations or key climbs.",
  },
  "soluciones.ejemplo.mtb.d3": {
    es: "Montaje en montaña: tapete protegido, staff y respaldo en cada punto.",
    en: "Mountain setup: protected mat, staff and backup at every point.",
  },
  "soluciones.ejemplo.ruta.nombre": { es: "Ciclismo de Ruta", en: "Road Cycling" },
  "soluciones.ejemplo.ruta.d1": {
    es: "Chip pegado a una placa de PVC: lectura precisa a alta velocidad.",
    en: "Chip attached to a PVC plate: accurate reads at high speed.",
  },
  "soluciones.ejemplo.ruta.d2": {
    es: "Llegadas masivas al sprint: tapete ancho con doble lectura.",
    en: "Mass sprint finishes: wide mat with dual reading.",
  },
  "soluciones.ejemplo.ruta.d3": {
    es: "Circuito cerrado o punto a punto sobre autopista.",
    en: "Closed circuit or point-to-point on highways.",
  },
  "soluciones.ejemplo.triatlon.nombre": { es: "Triatlón / Duatlón", en: "Triathlon / Duathlon" },
  "soluciones.ejemplo.triatlon.d1": {
    es: "TAG Multisport de tobillo: resiste la natación.",
    en: "Multisport ankle TAG: survives the swim.",
  },
  "soluciones.ejemplo.triatlon.d2": {
    es: "Alfombra adicional en la transición (T1/T2).",
    en: "Extra mat at transition (T1/T2).",
  },
  "soluciones.ejemplo.triatlon.d3": {
    es: "Tiempos por segmento: natación, bici y pie a la carrera.",
    en: "Per-segment times: swim, bike and run.",
  },
  "soluciones.ejemplo.trail.nombre": { es: "Trail / Trekking", en: "Trail / Trekking" },
  "soluciones.ejemplo.trail.d1": {
    es: "Chip en el zapato: resiste lodo y lluvia.",
    en: "Chip on the shoe: resists mud and rain.",
  },
  "soluciones.ejemplo.trail.d2": {
    es: "Splits en cada punto de control de montaña.",
    en: "Splits at every mountain checkpoint.",
  },
  "soluciones.ejemplo.trail.d3": {
    es: "Montaje itinerante: puntos remotos con equipo portátil.",
    en: "Roaming setup: remote checkpoints with portable gear.",
  },
  "soluciones.ejemplo.medida.nota": {
    es: "Montaje y splits a la medida: los definimos contigo en la cotización.",
    en: "Mounting and splits tailored to you: we define them together in your quote.",
  },

  "soluciones.suministros.titulo": {
    es: "Suministros para eventos",
    en: "Event supplies",
  },
  "soluciones.suministros.sub": {
    es: "Catálogo de lo que fabricamos en casa: pídelo junto con tu cronometraje o por separado, siempre a la medida.",
    en: "A catalog of what we make in-house: bundle it with your timing or order it separately, always tailored.",
  },
  "soluciones.sum.medallas.titulo": { es: "Medallas metálicas", en: "Metal medals" },
  "soluciones.sum.medallas.desc": {
    es: "Diseño y fabricación propia, 100% personalizadas con la identidad de tu evento.",
    en: "In-house design and manufacturing, 100% customized with your event's identity.",
  },
  "soluciones.sum.medallas.tamano": {
    es: "Desde 8 cm (base estándar); también en 5 cm y 6 cm según formato y edición.",
    en: "From 8 cm (standard base); also 5 cm and 6 cm depending on format and edition.",
  },
  "soluciones.sum.medallas.cinta": {
    es: "Cinta sublimada con los colores y logos de tu marca.",
    en: "Sublimated ribbon with your brand's colors and logos.",
  },
  "soluciones.sum.medallas.foto1alt": {
    es: "Medalla metálica fabricada por Venezuela Bike and Run — Carrera 5K/10K, 4ta edición (anverso y reverso)",
    en: "Metal medal manufactured by Venezuela Bike and Run — 5K/10K Race, 4th edition (front and back)",
  },
  "soluciones.sum.medallas.foto2alt": {
    es: "Par de medallas metálicas con cinta sublimada — fabricación propia",
    en: "Pair of metal medals with sublimated ribbon — in-house manufacturing",
  },
  "soluciones.sum.trofeos.titulo": { es: "Trofeos", en: "Trophies" },
  "soluciones.sum.trofeos.desc": {
    es: "Producidos por nosotros: piezas personalizadas y trofeos en impresión 3D con acabados y bases propias.",
    en: "Produced in-house: custom pieces and 3D-printed trophies with our own finishes and bases.",
  },
  "soluciones.sum.trofeos.p1": { es: "Piezas personalizadas", en: "Custom pieces" },
  "soluciones.sum.trofeos.p2": { es: "Impresión 3D", en: "3D printing" },
  "soluciones.sum.trofeos.p3": {
    es: "Bases y acabados propios",
    en: "Our own bases and finishes",
  },
  "soluciones.sum.dorsales.titulo": { es: "Dorsales", en: "Race bibs" },
  "soluciones.sum.dorsales.desc": {
    es: "Tres materiales para cada tipo de evento — todos compatibles con la lectura de las alfombras.",
    en: "Three materials for every kind of event — all compatible with mat reading.",
  },
  "soluciones.sum.dorsales.m1": {
    es: "Banner 8 mm — el estándar resistente.",
    en: "8 mm banner — the resistant standard.",
  },
  "soluciones.sum.dorsales.m2": {
    es: "Tela tipo paracaídas — ligera y flexible.",
    en: "Parachute fabric — light and flexible.",
  },
  "soluciones.sum.dorsales.m3": {
    es: "Tyvek — bajo pedido, resistente a la humedad y sin interferir la lectura.",
    en: "Tyvek — made to order, moisture-resistant and reading-friendly.",
  },
  "soluciones.sum.franelas.titulo": {
    es: "Franelas para running",
    en: "Running jerseys",
  },
  "soluciones.sum.franelas.desc": {
    es: "Fabricación propia en tela Dri-Fit: transpirables y de alto rendimiento, confeccionadas con las mejores telas del mercado.",
    en: "In-house manufacturing with Dri-Fit fabric: breathable and high-performance, sewn with the best fabrics on the market.",
  },
  "soluciones.sum.franelas.p1": {
    es: "Tela Dri-Fit",
    en: "Dri-Fit fabric",
  },
  "soluciones.sum.franelas.p2": {
    es: "Transpirable · alto rendimiento",
    en: "Breathable · high performance",
  },
  "soluciones.sum.franelas.p3": {
    es: "Diseño y tallas a la medida",
    en: "Custom design and sizes",
  },
  "soluciones.sum.foto.faltante.titulo": {
    es: "Galería real en camino",
    en: "Real gallery on the way",
  },
  "soluciones.sum.foto.faltante.sub": {
    es: "Fotos reales de producción propia — te las mostramos por WhatsApp al pedir tu cotización.",
    en: "Real photos of our production — we show them to you on WhatsApp when you request your quote.",
  },
  "soluciones.final.titulo": {
    es: "¿Armamos tu evento completo?",
    en: "Ready to build your whole event?",
  },
  "soluciones.final.sub": {
    es: "Cronometraje, medallas, dorsales y franelas en una sola cotización a la medida — sin montos automáticos.",
    en: "Timing, medals, bibs and jerseys in a single tailored quote — no automatic prices.",
  },

  // ─── Monitor Live ───────────────────────────────────────────────────────
  "monitor.badge": { es: "Nuevo · Monitor Live", en: "New · Live Monitor" },
  "monitor.h2": { es: "Tus resultados,", en: "Your results," },
  "monitor.h2.resaltado": { es: "en vivo", en: "live" },
  "monitor.h2.resto": { es: "y en el mismo lugar del evento", en: "right at the event venue" },
  "monitor.parrafo1": {
    es: "Tus resultados en vivo y en el mismo lugar del evento, tanto por código QR desde tu teléfono como en pantalla LED gigante. Consulta tus parciales y descarga tu certificado digital inmediato al cruzar la meta.",
    en: "Your results live and right at the event venue, both via QR code from your phone and on a giant LED screen. Check your split times and download your instant digital certificate as you cross the finish line.",
  },
  "monitor.parrafo2": {
    es: "El Monitor Live potencia la experiencia dentro del sitio del evento y trabaja de la mano con nuestra plataforma web de resultados VBRWorks®: en el sitio y desde cualquier lugar, siempre en tiempo real.",
    en: "The Live Monitor enhances the on-site experience and works hand in hand with our VBRWorks® web results platform: on site and from anywhere, always in real time.",
  },
  "monitor.h1.titulo": { es: "Resultados inmediatos", en: "Instant results" },
  "monitor.h1.desc": {
    es: "Publicados al instante, al cruzar la meta cada atleta aparece en pantalla.",
    en: "Published instantly — as each athlete crosses the finish line, they appear on screen.",
  },
  "monitor.h2.titulo": { es: "En el mismo sitio del evento", en: "At the event venue" },
  "monitor.h2.desc": {
    es: "Pantalla en vivo en la zona de meta: consulta sin esperas ni filas.",
    en: "Live screen in the finish area: check results with no waits or lines.",
  },
  "monitor.h3.titulo": { es: "Máxima precisión", en: "Maximum accuracy" },
  "monitor.h3.desc": {
    es: "Tiempos oficiales por chip, validados por nuestro sistema de cronometraje.",
    en: "Official chip times, validated by our timing system.",
  },
  "monitor.h4.titulo": { es: "Código QR en la meta", en: "QR code at the finish line" },
  "monitor.h4.desc": {
    es: "Escanea el QR con tu teléfono y consulta tus parciales al instante, sin descargar nada.",
    en: "Scan the QR code with your phone and instantly check your split times — nothing to download.",
  },
  "monitor.cta1": { es: "Ver resultados en línea", en: "View results online" },
  "monitor.cta2": { es: "Solicitar para mi evento", en: "Request for my event" },
  "monitor.envivo": { es: "EN VIVO", en: "LIVE" },
  "monitor.piePantalla": { es: "VBR Timing System · Pantalla del evento", en: "VBR Timing System · Event screen" },
  "monitor.actualizacion": { es: "Actualización continua", en: "Continuous updates" },

  // ─── Plataforma VBRWorks ────────────────────────────────────────────────
  "plataforma.badge": { es: "Plataforma en Línea", en: "Online Platform" },
  "plataforma.subtitulo": {
    es: "La plataforma de cronometraje y resultados más avanzada de Venezuela. Resultados en tiempo real, estadísticas y clasificaciones instantáneas.",
    en: "The most advanced timing and results platform in Venezuela. Real-time results, statistics and instant standings.",
  },
  "plataforma.panel": { es: "Panel de Resultados en Vivo", en: "Live Results Dashboard" },
  "plataforma.envivo": { es: "EN VIVO", en: "LIVE" },
  "plataforma.participantes": { es: "Participantes", en: "Participants" },
  "plataforma.lecturas": { es: "Lecturas", en: "Readings" },
  "plataforma.controles": { es: "Controles", en: "Checkpoints" },
  "plataforma.tiempo": { es: "Tiempo", en: "Time" },
  "plataforma.minuto": { es: "+89 este minuto", en: "+89 this minute" },
  "plataforma.precision": { es: "Precisión total", en: "Total accuracy" },
  "plataforma.activos": { es: "Todos activos", en: "All active" },
  "plataforma.cronometro": { es: "Cronómetro activo", en: "Stopwatch running" },
  "plataforma.clasificacion": { es: "Clasificación General", en: "General Standings" },
  "plataforma.atleta": { es: "Atleta", en: "Athlete" },
  "plataforma.tiempoCol": { es: "Tiempo", en: "Time" },
  "plataforma.mostrando": {
    es: "Mostrando 5 de 127 resultados",
    en: "Showing 5 of 127 results",
  },
  "plataforma.cronoProfesional": { es: "Cronometraje Profesional", en: "Professional Timing" },
  "plataforma.cronoProfesional.desc": {
    es: "Sistema RFID de alta precisión",
    en: "High-precision RFID system",
  },
  "plataforma.resultadosVivo": { es: "Resultados en Vivo", en: "Live Results" },
  "plataforma.resultadosVivo.desc": {
    es: "Publicación instantánea al cruce",
    en: "Instant publishing at the finish",
  },
  "plataforma.estadisticas": { es: "Estadísticas Detalladas", en: "Detailed Statistics" },
  "plataforma.estadisticas.desc": {
    es: "Tiempos parciales, pace y más",
    en: "Split times, pace and more",
  },
  "plataforma.accesoMovil": { es: "Acceso Móvil", en: "Mobile Access" },
  "plataforma.accesoMovil.desc": {
    es: "Consulta desde cualquier dispositivo",
    en: "Check from any device",
  },
  "plataforma.cta1": { es: "Ver Plataforma de Resultados", en: "View Results Platform" },
  "plataforma.cta2": { es: "Abrir en pantalla completa", en: "Open in full screen" },

  // ─── Clientes y aliados / testimonios ──────────────────────────────────
  "clientes.titulo": { es: "Clientes y Aliados", en: "Clients and Partners" },
  "clientes.subtitulo": {
    es: "Trabajamos con las marcas y organizaciones más importantes del deporte de Venezuela y Colombia.",
    en: "We work with the most important sports brands and organizations in Venezuela and Colombia.",
  },
  "clientes.t1.nombre": { es: "Dirección de Evento", en: "Event Director" },
  "clientes.t1.rol": { es: "Maratón de Caracas", en: "Caracas Marathon" },
  "clientes.t1.cita": {
    es: "VzlaBike and Run transformó nuestro evento. Los resultados en tiempo real y la plataforma VBRWorks nos dieron un nivel de profesionalismo que nunca habíamos tenido.",
    en: "VzlaBike and Run transformed our event. Real-time results and the VBRWorks platform gave us a level of professionalism we had never had before.",
  },
  "clientes.t2.nombre": { es: "Organizadora Deportiva", en: "Sports Organizer" },
  "clientes.t2.rol": { es: "Circuito Running Femenino", en: "Women's Running Circuit" },
  "clientes.t2.cita": {
    es: "La atención al detalle y el soporte técnico 24/7 hacen de VzlaBike and Run el mejor aliado para cualquier evento deportivo. Altamente recomendados.",
    en: "Attention to detail and 24/7 technical support make VzlaBike and Run the best ally for any sporting event. Highly recommended.",
  },
  "clientes.t3.nombre": { es: "Atleta Profesional", en: "Professional Athlete" },
  "clientes.t3.rol": { es: "Running y Triatlón", en: "Running and Triathlon" },
  "clientes.t3.cita": {
    es: "Como atleta, poder ver mis tiempos parciales y resultados en tiempo real durante la carrera es increíble. La tecnología que usan es de primer nivel mundial.",
    en: "As an athlete, being able to see my split times and real-time results during the race is amazing. The technology they use is world-class.",
  },
  "clientes.t4.nombre": { es: "VzlaBike and Run", en: "VzlaBike and Run" },
  "clientes.t4.rol": {
    es: "Equipo organizador · Trayectoria internacional",
    en: "Organizing team · International track record",
  },
  "clientes.t4.cita": {
    es: "Más de dos décadas llevando eventos internacionales a Venezuela nos respaldan: del ciclismo y el running al triatlón, cada competencia cumple el estándar de las grandes citas del continente. En 2026 asumimos un nuevo reto con el Duatlón de las Américas, llevando nuestra experiencia y tecnología a una de las pruebas más exigentes de la región.",
    en: "More than two decades bringing international events to Venezuela back us up: from cycling and running to triathlon, every race meets the standard of the continent's top events. In 2026 we took on a new challenge with the Duatlón de las Américas, bringing our experience and technology to one of the region's most demanding races.",
  },
  "clientes.t4.badge": { es: "Reseña destacada", en: "Featured review" },
  "clientes.testimonioAria": { es: "Testimonio", en: "Testimonial" },

  // ─── Eventos — listado público (/eventos) ───────────────────────────────
  "eventos.volver": { es: "Volver al Inicio", en: "Back to Home" },
  "eventos.paginaTitulo": { es: "Todos los Eventos", en: "All Events" },
  "eventos.paginaSubtitulo": {
    es: "Descubre todos los eventos deportivos organizados por VzlaBike and Run. Carreras, MTB, Triatlones y más en Venezuela.",
    en: "Discover all the sports events organized by VzlaBike and Run. Road races, MTB, triathlons and more in Venezuela.",
  },
  "eventos.statTotal": { es: "eventos totales", en: "total events" },
  "eventos.statProximos": { es: "próximos", en: "upcoming" },
  "eventos.statInscripciones": { es: "inscripciones", en: "registrations" },
  "eventos.filtros.todos": { es: "Todos", en: "All" },
  "eventos.filtros.carreras": { es: "Carreras", en: "Road Races" },
  "eventos.filtros.mtb": { es: "MTB", en: "MTB" },
  "eventos.filtros.triatlon": { es: "Triatlón", en: "Triathlon" },
  "eventos.filtros.virtual": { es: "Virtual", en: "Virtual" },
  "eventos.buscarPh": { es: "Buscar evento...", en: "Search event..." },
  "eventos.proximosTitulo": { es: "Próximos Eventos", en: "Upcoming Events" },
  "eventos.pasadosTitulo": { es: "Eventos Pasados", en: "Past Events" },
  "eventos.vacioTitulo": {
    es: "No se encontraron eventos",
    en: "No events found",
  },
  "eventos.vacioFiltros": {
    es: "Intenta con otros filtros o términos de búsqueda",
    en: "Try different filters or search terms",
  },
  "eventos.vacioSinEventos": {
    es: "Aún no hay eventos disponibles",
    en: "No events available yet",
  },
  "eventos.limpiarFiltros": { es: "Limpiar filtros", en: "Clear filters" },
  "eventos.destacado": { es: "Destacado", en: "Featured" },
  "eventos.finalizado": { es: "Finalizado", en: "Completed" },
  "eventos.desde": { es: "Desde", en: "From" },
  "eventos.verDetalles": { es: "Ver Detalles", en: "View Details" },
  // Etiqueta de categoría en el badge de la tarjeta (derivada de sportType)
  "eventos.cat.carrera": { es: "Carrera", en: "Race" },
  "eventos.cat.triatlon": { es: "Triatlón", en: "Triathlon" },
  "eventos.cat.virtual": { es: "Virtual", en: "Virtual" },
  "eventos.cat.mtb": { es: "MTB", en: "MTB" },

  // ─── Eventos — detalle del evento (/eventos/[slug]) ─────────────────────
  "detalle.inscripcionesAbiertas": {
    es: "Inscripciones Abiertas",
    en: "Registration Open",
  },
  "detalle.cuentaRegresiva": { es: "Cuenta Regresiva", en: "Countdown" },
  "detalle.infoGeneral": {
    es: "Información General",
    en: "General Information",
  },
  "detalle.detallesTitulo": {
    es: "Detalles del Evento",
    en: "Event Details",
  },
  "detalle.distancias": { es: "Distancia(s)", en: "Distance(s)" },
  "detalle.disciplina": { es: "Disciplina", en: "Discipline" },
  "detalle.lugar": { es: "Lugar", en: "Location" },
  "detalle.organizador": { es: "Organizador", en: "Organizer" },
  "detalle.participantes": { es: "Participantes", en: "Participants" },
  "detalle.calculoEdad": { es: "Cálculo de Edad", en: "Age Calculation" },
  "detalle.edadCalendario": { es: "Año Calendario", en: "Calendar Year" },
  "detalle.edadDiaEvento": {
    es: "Fecha del Día del Evento",
    en: "Event Day Date",
  },
  "detalle.distanciasCupos": {
    es: "Distancias y Cupos",
    en: "Distances & Spots",
  },
  "detalle.distanciasNota": {
    es: "Cada distancia tiene su propio cupo, precio y categorías — al inscribirte eliges una y el formulario aplica solo sus reglas.",
    en: "Each distance has its own cap, price and categories — when you register you pick one and the form applies only its rules.",
  },
  "detalle.recreativa": { es: "Recreativa", en: "Recreational" },
  "detalle.caminata": {
    es: "Caminata / recreativa",
    en: "Walk / recreational",
  },
  "detalle.agotada": { es: "Agotada", en: "Sold out" },
  "detalle.cupoCompleto": {
    es: "Cupo completo ({n} participantes)",
    en: "Full ({n} participants)",
  },
  "detalle.cuposRestantes": {
    es: "{r} de {m} cupos disponibles",
    en: "{r} of {m} spots available",
  },
  "detalle.cupoSinLimite": {
    es: "Cupo disponible · sin límite propio",
    en: "Open capacity · no individual cap",
  },
  "detalle.categoriasTitulo": {
    es: "Categorías por Edad",
    en: "Age Categories",
  },
  "detalle.categoriasNota": {
    es: "Las categorías se asignan automáticamente al momento de la inscripción según la disciplina",
    en: "Categories are assigned automatically at registration based on the",
  },
  "detalle.categoriasNotaFin": { es: ".", en: " discipline." },
  "detalle.cronogramaTitulo": {
    es: "Cronograma del Evento",
    en: "Event Schedule",
  },
  // Mapas / Recorridos (croquis por distancia o general del evento)
  "detalle.mapasTitulo": {
    es: "Mapas / Recorridos",
    en: "Route Maps",
  },
  "detalle.mapasNota": {
    es: "Croquis y trazados oficiales de las rutas por distancia",
    en: "Official course maps for each distance",
  },
  "detalle.mapasGeneral": {
    es: "Mapa general del evento",
    en: "General event map",
  },
  "detalle.actividadDefault": { es: "Actividad", en: "Activity" },
  "detalle.franelaTitulo": {
    es: "Franela Oficial del Evento",
    en: "Official Event Shirt",
  },
  "detalle.kitContenido": { es: "Contenido del Kit", en: "Kit Contents" },
  "detalle.kitTitulo": { es: "Kit de Participante", en: "Participant Kit" },
  "detalle.kitNota": {
    es: "Todo lo que incluye tu inscripción",
    en: "Everything included with your registration",
  },
  "detalle.premiosTitulo": { es: "Premios", en: "Awards" },
  "detalle.premiosNota": {
    es: "Reconocimiento a los mejores",
    en: "Recognition for the best",
  },
  "detalle.afichesTitulo": {
    es: "Afiches de Premios",
    en: "Prize Posters",
  },
  "detalle.reglasTitulo": {
    es: "Reglas y Reglamento",
    en: "Rules & Regulations",
  },
  "detalle.descargarReglamento": {
    es: "Descargar Reglamento (PDF)",
    en: "Download Regulations (PDF)",
  },
  "detalle.reglamentoArchivo": {
    es: "Reglamento del organizador (archivo)",
    en: "Organizer's regulations (file)",
  },
  "detalle.resultadosTitulo": {
    es: "Resultados del Evento",
    en: "Event Results",
  },
  "detalle.plataformaResultados": {
    es: "Plataforma de Resultados",
    en: "Results Platform",
  },
  "detalle.enLinea": { es: "EN LÍNEA", en: "ONLINE" },
  "detalle.sportCiclismo": { es: "Ciclismo", en: "Cycling" },
  "detalle.sportRunning": { es: "Running", en: "Running" },
  "detalle.sportMulti": { es: "Multideporte", en: "Multisport" },
  "detalle.resCronoL": { es: "Cronometraje RFID", en: "RFID Timing" },
  "detalle.resCronoD": { es: "Tiempos oficiales", en: "Official times" },
  "detalle.resVivoL": { es: "En Vivo", en: "Live" },
  "detalle.resVivoD": { es: "Tiempo real", en: "Real time" },
  "detalle.resStatsL": { es: "Estadísticas", en: "Statistics" },
  "detalle.resStatsD": { es: "Data detallada", en: "Detailed data" },
  "detalle.resClasL": { es: "Clasificaciones", en: "Standings" },
  "detalle.resClasD": { es: "Posiciones", en: "Positions" },
  "detalle.verResultados": { es: "Ver Resultados", en: "View Results" },
  "detalle.resultadosPor": {
    es: "Resultados procesados por VBRWorks®",
    en: "Results processed by VBRWorks®",
  },
  "detalle.inversion": { es: "Inversión", en: "Entry Fee" },
  "detalle.cuposDisponibles": {
    es: "Cupos disponibles",
    en: "Spots available",
  },
  "detalle.de": { es: "de", en: "of" },
  "detalle.pocosCupos": {
    es: "¡Quedan pocos cupos!",
    en: "Only a few spots left!",
  },
  "detalle.cuposAgotados": { es: "Cupos agotados", en: "Sold out" },
  // Aviso del bloque de agotamiento (imagen configurada o respaldo VBR)
  "detalle.cuposAgotadosNota": {
    es: "La inscripción de este evento está cerrada porque se alcanzó el máximo de participantes. ¡Gracias por tu interés! Nos vemos en el próximo evento.",
    en: "Registration for this event is closed because the maximum number of participants has been reached. Thank you for your interest! See you at the next event.",
  },
  "detalle.cuposAgotadosManual": {
    es: "El organizador cerró la inscripción de este evento (cupos agotados). ¡Gracias por tu interés! Nos vemos en el próximo evento.",
    en: "The organizer has closed registration for this event (sold out). Thank you for your interest! See you at the next event.",
  },
  "detalle.verInscritos": {
    es: "Ver lista de inscritos",
    en: "View registered athletes",
  },
  "detalle.eventoCancelado": {
    es: "Evento Cancelado",
    en: "Event Cancelled",
  },
  "detalle.inscProximamente": {
    es: "Inscripciones Próximamente",
    en: "Registration Coming Soon",
  },
  "detalle.inscCerradas": {
    es: "Inscripciones Cerradas",
    en: "Registration Closed",
  },
  "detalle.inscribirme": { es: "Inscribirme Ahora", en: "Register Now" },
  "detalle.verRecorrido": {
    es: "Ver recorrido en PlotARoute",
    en: "View course on PlotARoute",
  },
  "detalle.aceptaLiberacion": {
    es: "Acepta la liberación de responsabilidad al inscribirte",
    en: "You accept the liability waiver when registering",
  },
  "detalle.metodosPago": {
    es: "Métodos de pago aceptados:",
    en: "Accepted payment methods:",
  },
  "detalle.pagoMovil": { es: "Pago Móvil", en: "Mobile Payment" },
  "detalle.transferencia": { es: "Transferencia", en: "Bank Transfer" },
  // Etiquetas de disciplina (badge del banner + tarjeta Disciplina)
  "detalle.sport.running": { es: "Running / Carrera", en: "Running / Road Race" },
  "detalle.sport.mtb": { es: "Ciclismo MTB", en: "MTB Cycling" },
  "detalle.sport.triathlon": { es: "Triatlón", en: "Triathlon" },
  "detalle.sport.trekking": { es: "Trekking", en: "Trekking" },
  "detalle.sport.virtual": { es: "Virtual", en: "Virtual" },
  "detalle.sport.duathlon": { es: "Duatlón", en: "Duathlon" },
  "detalle.sport.aquathlon": { es: "Acuatlón", en: "Aquathlon" },
  "detalle.sport.trail": { es: "Trail Running", en: "Trail Running" },
  "detalle.sport.recreativo": {
    es: "Recreativo (Tiempo Protegido)",
    en: "Recreational (Protected Time)",
  },
  "detalle.sport.seguridad": {
    es: "Organismos de Seguridad",
    en: "Security Agencies",
  },
  "detalle.sport.other": { es: "Otro", en: "Other" },
  "detalle.sport.mtb-ruta": {
    es: "MTB + Ruta (Combinado)",
    en: "MTB + Road (Combined)",
  },
  // Widget público de consulta de dorsal + caja de retiro (barra lateral del
  // detalle). Solo TEXTOS de la interfaz: la consulta y los datos que devuelve
  // la API no cambian.
  "detalle.consultaTitulo": {
    es: "¿Ya te inscribiste? Consulta tu dorsal y caja",
    en: "Already registered? Check your bib number and pickup box",
  },
  // Widget PROMINENTE "Busca tu dorsal" (tarjeta de alto contraste): título
  // directo, subtítulo explicativo y llamada a la acción visible.
  "detalle.consultaTituloGrande": {
    es: "Busca tu dorsal",
    en: "Find your bib number",
  },
  "detalle.consultaSubtitulo": {
    es: "Ingresa tu número de documento (solo el número) y mira al instante tu dorsal asignado y la caja donde retiras tu kit.",
    en: "Enter your document number (number only) to instantly see your assigned bib number and your kit pickup box.",
  },
  "detalle.consultaCta": {
    es: "Consultar mi dorsal",
    en: "Check my bib",
  },
  "detalle.consultaPlaceholder": {
    es: "Tu cédula o pasaporte (ej: 12345678)",
    en: "Your ID or passport (e.g. 12345678)",
  },
  "detalle.consultaAria": {
    es: "Número de documento para consultar inscripción",
    en: "Document number to look up your registration",
  },
  "detalle.consultaBoton": { es: "Consultar", en: "Look up" },
  "detalle.consultaCedulaCorta": {
    es: "Ingresa tu número de documento",
    en: "Enter your document number",
  },
  "detalle.consultaError": {
    es: "No se pudo consultar. Intenta de nuevo.",
    en: "Could not look it up. Please try again.",
  },
  "detalle.consultaConfirmado": { es: "Confirmado", en: "Confirmed" },
  "detalle.consultaRechazado": { es: "Rechazado", en: "Rejected" },
  "detalle.consultaPendiente": {
    es: "Pendiente de aprobación",
    en: "Pending approval",
  },
  "detalle.consultaCategoria": { es: "Categoría:", en: "Category:" },
  "detalle.consultaDorsal": { es: "Dorsal #{n}", en: "Bib #{n}" },
  "detalle.consultaRetiro": {
    es: "Retira tu kit, número y chip en esa caja",
    en: "Pick up your kit, bib and chip at that box",
  },
  "detalle.consultaSinDorsal": {
    es: "Tu dorsal y caja se asignan automáticamente cuando el organizador apruebe tu pago.",
    en: "Your bib number and box are assigned automatically once the organizer approves your payment.",
  },
  "detalle.consultaMotivo": { es: "Motivo:", en: "Reason:" },
  "detalle.consultaCorrige": {
    es: "Corrige lo indicado y vuelve a reportar tu pago por WhatsApp para participar.",
    en: "Fix the issue and re-report your payment via WhatsApp to take part.",
  },
  "detalle.consultaWhatsapp": {
    es: "Corregir / reportar por WhatsApp",
    en: "Fix / report via WhatsApp",
  },
  "detalle.consultaNoEncontrado": {
    es: "No encontramos una inscripción con esa cédula en este evento.",
    en: "We couldn't find a registration with that ID in this event.",
  },

  // ─── Contacto ───────────────────────────────────────────────────────────
  "contacto.titulo": { es: "Contáctanos", en: "Contact Us" },
  "contacto.subtitulo": {
    es: "¿Listo para llevar tu evento al siguiente nivel? Contáctanos y recibe una cotización personalizada.",
    en: "Ready to take your event to the next level? Contact us and get a personalized quote.",
  },
  "contacto.nombre": { es: "Nombre Completo *", en: "Full Name *" },
  "contacto.nombrePh": { es: "Tu nombre", en: "Your name" },
  "contacto.email": { es: "Email *", en: "Email *" },
  "contacto.telefono": { es: "Teléfono *", en: "Phone *" },
  "contacto.tipoEvento": { es: "Tipo de Evento *", en: "Event Type *" },
  "contacto.seleccionar": { es: "Seleccionar", en: "Select" },
  "contacto.carrera": { es: "Carrera (Running)", en: "Race (Running)" },
  "contacto.triatlon": { es: "Triatlón", en: "Triathlon" },
  "contacto.mtb": { es: "MTB / Ciclismo", en: "MTB / Cycling" },
  "contacto.virtual": { es: "Evento Virtual", en: "Virtual Event" },
  "contacto.otro": { es: "Otro", en: "Other" },
  // ── Selector de asunto + campos condicionales del contacto ──
  // Las 19 opciones del asunto NO viven aquí: se renderizan desde el catálogo
  // único src/lib/contacto-asuntos.ts (misma fuente para vista, endpoint y
  // subject del correo).
  "contacto.asuntoLabel": { es: "Asunto *", en: "Subject *" },
  "contacto.asuntoPh": {
    es: "Selecciona un asunto",
    en: "Select a subject",
  },
  "contacto.comercialNota": {
    es: "Para cotizarte con precisión, cuéntanos los datos de tu evento:",
    en: "To give you an accurate quote, tell us about your event:",
  },
  "contacto.cedula": { es: "Cédula *", en: "ID Number *" },
  "contacto.cedulaPh": {
    es: "V-12345678 (o documento de la persona de contacto)",
    en: "V-12345678 (or contact person's ID)",
  },
  "contacto.rifEmpresa": { es: "RIF / Empresa *", en: "Tax ID / Company *" },
  "contacto.rifPh": {
    es: "RIF y nombre de la empresa, club o institución",
    en: "Tax ID and company, club or institution name",
  },
  "contacto.fechaEstimada": {
    es: "Fecha estimada del evento *",
    en: "Estimated event date *",
  },
  "contacto.ciudad": { es: "Ciudad *", en: "City *" },
  "contacto.ciudadPh": {
    es: "Ciudad y estado donde se realizaría",
    en: "City and state where it would take place",
  },
  "contacto.disciplina": { es: "Disciplina *", en: "Discipline *" },
  "contacto.disciplinaPh": {
    es: "Carrera, MTB, triatlón, duatlón, caminata…",
    en: "Running, MTB, triathlon, duathlon, walk…",
  },
  "contacto.cantidadAtletas": {
    es: "Cantidad estimada de atletas *",
    en: "Estimated number of athletes *",
  },
  "contacto.cantidadPh": { es: "Ej.: 300–500", en: "e.g. 300–500" },
  "contacto.notaReglamento": {
    es: "Antes de escribirnos, ten en cuenta el Reglamento General vigente: las inscripciones NO son reembolsables salvo caso de fuerza mayor debidamente documentado y aprobado por la organización. Los reclamos de resultados se reciben POR ESCRITO en la mesa oficial dentro de los 20 (veinte) minutos siguientes a la publicación preliminar en pantalla LED / Monitor Live, únicamente por el atleta afectado en persona y con un depósito de $50 USD (reembolsable solo si el reclamo procede).",
    en: "Before writing to us, please note the current General Rules: registrations are NON-refundable except for documented force majeure approved by the organization. Result claims are accepted IN WRITING at the official desk within 20 (twenty) minutes after the preliminary LED screen / Live Monitor posting, by the affected athlete only in person, with a $50 USD deposit (refunded only if the claim proceeds).",
  },
  "contacto.eventoConsulta": {
    es: "Evento de tu consulta *",
    en: "Event of your inquiry *",
  },
  "contacto.eventoPh": {
    es: "Selecciona el evento activo",
    en: "Select the active event",
  },
  "contacto.eventoCargando": {
    es: "Cargando eventos activos…",
    en: "Loading active events…",
  },
  "contacto.eventoError": {
    es: "No pudimos cargar los eventos activos. Vuelve a elegir el asunto para reintentar o describe el evento en el mensaje.",
    en: "We could not load the active events. Re-select the subject to retry or describe the event in the message.",
  },
  "contacto.eventoVacio": {
    es: "No hay eventos activos publicados ahora mismo — describe tu consulta en el mensaje.",
    en: "There are no active events published right now — describe your inquiry in the message.",
  },
  "contacto.mensaje": { es: "Mensaje *", en: "Message *" },
  "contacto.mensajePh": { es: "Cuéntanos sobre tu evento...", en: "Tell us about your event..." },
  "contacto.enviando": { es: "Enviando...", en: "Sending..." },
  "contacto.enviar": { es: "Enviar Mensaje", en: "Send Message" },
  "contacto.toast.titulo": { es: "¡Mensaje Enviado! 📬", en: "Message Sent! 📬" },
  "contacto.toast.desc": {
    es: "Hemos recibido tu mensaje. Nos pondremos en contacto contigo pronto.",
    en: "We have received your message. We will contact you soon.",
  },
  // Solicitud de presupuesto: confirmación y error del envío real al servidor
  "contacto.enviadoTitulo": { es: "¡Solicitud recibida!", en: "Request received!" },
  "contacto.enviadoDesc": {
    es: "Tu solicitud de presupuesto quedó registrada. Nuestro equipo te contactará muy pronto.",
    en: "Your quote request has been registered. Our team will contact you soon.",
  },
  "contacto.errorTitulo": { es: "No se pudo enviar", en: "Could not send" },
  "contacto.errorEnvio": {
    es: "No pudimos registrar tu solicitud. Revisa los datos e intenta de nuevo.",
    en: "We could not register your request. Please check the data and try again.",
  },
  "contacto.errorConexion": {
    es: "Error de conexión. Verifica tu internet e intenta de nuevo.",
    en: "Connection error. Check your internet and try again.",
  },
  "contacto.sedeMerida": {
    es: "Sede principal: Mérida, estado Mérida, Venezuela",
    en: "Main headquarters: Mérida, Mérida State, Venezuela",
  },
  "contacto.sedeCaracas": {
    es: "Sucursal: Caracas",
    en: "Branch: Caracas",
  },
  "contacto.sedeCucuta": {
    es: "Sucursal: Cúcuta, Colombia, Norte de Santander",
    en: "Branch: Cúcuta, Colombia, Norte de Santander",
  },
  "contacto.zonasTitulo": { es: "Zonas de operación", en: "Operating regions" },
  "contacto.zonaMerida": { es: "Mérida", en: "Mérida" },
  "contacto.zonaMeridaDesc": {
    es: "Sede principal · Operaciones en toda Venezuela",
    en: "Main headquarters · Operations across Venezuela",
  },
  "contacto.zonaCaracas": { es: "Caracas", en: "Caracas" },
  "contacto.zonaCaracasDesc": {
    es: "Sucursal · Operaciones nacionales",
    en: "Branch · Nationwide operations",
  },
  "contacto.zonaColombia": { es: "Cúcuta, Colombia", en: "Cúcuta, Colombia" },
  "contacto.zonaColombiaDesc": {
    es: "Sucursal · Con nuestra marca aliada Active Evolution",
    en: "Branch · With our partner brand Active Evolution",
  },
  "contacto.zonaColombiaIg": {
    es: "Instagram · Active Evolution",
    en: "Instagram · Active Evolution",
  },
  "contacto.telefonoTitulo": { es: "Teléfono", en: "Phone" },
  "contacto.telefonoColombiaTitulo": {
    es: "Teléfono Colombia",
    en: "Colombia Phone",
  },
  "contacto.emailTitulo": { es: "Email", en: "Email" },
  "contacto.whatsapp": { es: "WhatsApp", en: "WhatsApp" },
  "contacto.direccion": { es: "Dirección", en: "Address" },
  "contacto.horario": { es: "Horario", en: "Hours" },
  "contacto.horario1": { es: "Lun - Vie: 8:00 AM - 6:00 PM", en: "Mon - Fri: 8:00 AM - 6:00 PM" },
  "contacto.horario2": { es: "Sáb: 9:00 AM - 2:00 PM", en: "Sat: 9:00 AM - 2:00 PM" },
  "contacto.seguenos": { es: "Síguenos en Redes Sociales", en: "Follow Us on Social Media" },

  // ─── Footer ─────────────────────────────────────────────────────────────
  "footer.descripcion": {
    es: "Empresa líder en cronometraje deportivo y organización de eventos en Venezuela. Más de 25 años de experiencia garantizando resultados de primer nivel.",
    en: "Leading company in sports timing and event organization in Venezuela. Over 25 years of experience delivering first-class results.",
  },
  "footer.enlacesRapidos": { es: "Enlaces Rápidos", en: "Quick Links" },
  "footer.servicios": { es: "Servicios", en: "Services" },
  "footer.contacto": { es: "Contacto", en: "Contact" },
  "footer.legal": { es: "Legal", en: "Legal" },
  "footer.cronometraje": { es: "Cronometraje", en: "Timing" },
  "footer.inscripciones": { es: "Inscripciones", en: "Registrations" },
  "footer.resultadosVivo": { es: "Resultados en Vivo", en: "Live Results" },
  "footer.fotografia": { es: "Fotografía", en: "Photography" },
  "footer.timingTags": { es: "Timing Tags", en: "Timing Tags" },
  "footer.terminos": { es: "Términos de Servicio", en: "Terms of Service" },
  "footer.privacidad": { es: "Política de Privacidad", en: "Privacy Policy" },
  "footer.volverInicio": { es: "Volver al inicio", en: "Back to Home" },
  "footer.volverArriba": { es: "Volver arriba", en: "Back to top" },
  "footer.copyright": {
    es: "Todos los derechos reservados.",
    en: "All rights reserved.",
  },

  // ─── Modales legales ────────────────────────────────────────────────
  "legal.cerrar": { es: "Cerrar", en: "Close" },

  // ─── Banner / botones flotantes ────────────────────────────────────────
  "banner.envivo": { es: "En Vivo", en: "Live" },
  "banner.mensaje1": { es: "Plataforma de Resultados", en: "Results Platform" },
  "banner.mensaje2": { es: "activa", en: "active" },
  "banner.lecturas": { es: "lecturas", en: "readings" },
  "banner.ver": { es: "Ver Resultados", en: "View Results" },
  "banner.verCorto": { es: "Ver", en: "View" },
  "banner.cerrar": { es: "Cerrar banner", en: "Close banner" },
  "float.plataformaActiva": { es: "Plataforma activa", en: "Platform active" },
  "float.texto": {
    es: "Consulta clasificaciones, tiempos oficiales y estadísticas detalladas de todos los eventos.",
    en: "Check standings, official times and detailed statistics for all events.",
  },
  "float.consultar": { es: "Consultar Resultados", en: "Check Results" },
  "float.verPlataforma": { es: "Ver Plataforma de Resultados", en: "View Results Platform" },
  "whatsapp.enlinea": { es: "En línea", en: "Online" },
  "whatsapp.texto": {
    es: "¿Necesitas información? Escríbenos por WhatsApp y te responderemos lo antes posible.",
    en: "Need information? Message us on WhatsApp and we'll get back to you as soon as possible.",
  },
  "whatsapp.chatear": { es: "Chatear ahora", en: "Chat now" },
  "whatsapp.contactar": { es: "Contactar por WhatsApp", en: "Contact via WhatsApp" },

  // ─── Páginas legales (títulos) ─────────────────────────────────────────
  "legal.terminos.titulo": { es: "Términos de Servicio", en: "Terms of Service" },
  "legal.privacidad.titulo": { es: "Política de Privacidad", en: "Privacy Policy" },

  // ─── Pop-up del sitio (contenido gestionado en el panel; aquí solo las
  //     etiquetas fijas de la interfaz) ──────────────────────────────────
  "popup.cerrar": { es: "Cerrar", en: "Close" },
  "popup.seguirNavegando": {
    es: "Seguir navegando",
    en: "Continue browsing",
  },

  // ─── Detalles navideños (se apagan con seasonal.ts) ────────────────────
  "navidad.saludo": { es: "¡Feliz Navidad!", en: "Merry Christmas!" },
  "navidad.mensaje": {
    es: "Temporada de asociación y de metas: prepárate para los próximos eventos de Venezuela Bike and Run.",
    en: "A season of goals with Venezuela Bike and Run — get ready for what's coming.",
  },
  "navidad.ariaSaludo": { es: "Saludo navideño", en: "Christmas greeting" },
  "navidad.cerrar": { es: "Cerrar saludo", en: "Dismiss greeting" },
};

const STORAGE_KEY = "vbr-lang";

interface LanguageContextValue {
  lang: Lang;
  setLang: (l: Lang) => void;
  toggle: () => void;
  t: (key: string) => string;
}

const LanguageContext = createContext<LanguageContextValue>({
  lang: "es",
  setLang: () => {},
  toggle: () => {},
  t: (key) => STR[key]?.es ?? key,
});

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>("es");

  // Recupera el idioma guardado después de montar (sin mismatch de hidratación)
  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = window.localStorage.getItem(STORAGE_KEY);
    } catch {
      saved = null;
    }
    if (saved === "es" || saved === "en") setLangState(saved);
  }, []);

  // <html lang> siempre coherente con el idioma activo
  useEffect(() => {
    try {
      document.documentElement.lang = lang === "en" ? "en" : "es";
    } catch {
      /* no-op */
    }
  }, [lang]);

  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    try {
      window.localStorage.setItem(STORAGE_KEY, l);
    } catch {
      /* almacenamiento no disponible: el idioma vive solo en memoria */
    }
  }, []);

  const toggle = useCallback(() => {
    setLangState((prev) => {
      const next: Lang = prev === "es" ? "en" : "es";
      try {
        window.localStorage.setItem(STORAGE_KEY, next);
      } catch {
        /* no-op */
      }
      return next;
    });
  }, []);

  const t = useCallback((key: string) => STR[key]?.[lang] ?? key, [lang]);

  return (
    <LanguageContext.Provider value={{ lang, setLang, toggle, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}
