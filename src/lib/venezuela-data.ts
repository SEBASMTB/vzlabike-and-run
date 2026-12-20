/**
 * Datos de Venezuela — Estados y Clubes/Teams deportivos
 * Usado en el formulario de inscripción
 */

// ============================================================
// Estados de Venezuela (24 estados + Distrito Capital)
// ============================================================

export interface EstadoVE {
  nombre: string;
  capital: string;
  iso: string;
}

export const ESTADOS_VENEZUELA: EstadoVE[] = [
  { nombre: "Distrito Capital", capital: "Caracas", iso: "VE-A" },
  { nombre: "Amazonas", capital: "Puerto Ayacucho", iso: "VE-Z" },
  { nombre: "Anzoátegui", capital: "Barcelona", iso: "VE-B" },
  { nombre: "Apure", capital: "San Fernando de Apure", iso: "VE-C" },
  { nombre: "Aragua", capital: "Maracay", iso: "VE-D" },
  { nombre: "Barinas", capital: "Barinas", iso: "VE-E" },
  { nombre: "Bolívar", capital: "Ciudad Bolívar", iso: "VE-F" },
  { nombre: "Carabobo", capital: "Valencia", iso: "VE-G" },
  { nombre: "Cojedes", capital: "San Carlos", iso: "VE-H" },
  { nombre: "Delta Amacuro", capital: "Tucupita", iso: "VE-I" },
  { nombre: "Falcón", capital: "Coro", iso: "VE-J" },
  { nombre: "Guárico", capital: "San Juan de los Morros", iso: "VE-K" },
  { nombre: "Lara", capital: "Barquisimeto", iso: "VE-L" },
  { nombre: "Mérida", capital: "Mérida", iso: "VE-M" },
  { nombre: "Miranda", capital: "Los Teques", iso: "VE-N" },
  { nombre: "Monagas", capital: "Maturín", iso: "VE-O" },
  { nombre: "Nueva Esparta", capital: "La Asunción", iso: "VE-P" },
  { nombre: "Portuguesa", capital: "Guanare", iso: "VE-R" },
  { nombre: "Sucre", capital: "Cumaná", iso: "VE-S" },
  { nombre: "Táchira", capital: "San Cristóbal", iso: "VE-T" },
  { nombre: "Trujillo", capital: "Trujillo", iso: "VE-U" },
  { nombre: "Vargas (La Guaira)", capital: "La Guaira", iso: "VE-X" },
  { nombre: "Yaracuy", capital: "San Felipe", iso: "VE-Y" },
  { nombre: "Zulia", capital: "Maracaibo", iso: "VE-V" },
];

// ============================================================
// Parentescos para contacto de emergencia
// ============================================================

export const PARENTESCOS = [
  "Esposo/a",
  "Esposa/o",
  "Padre",
  "Madre",
  "Hijo/a",
  "Hermano/a",
  "Tío/a",
  "Primo/a",
  "Familiar",
  "Amigo/a",
  "Sobrino/a",
  "Abuelo/a",
  "Otro",
] as const;

// ============================================================
// Clubes y Teams deportivos de Venezuela
// ============================================================

export interface ClubDeportivo {
  nombre: string;
  tipo: "ciclismo" | "atletismo" | "multi";
  estado?: string;
}

export const CLUBES_VENEZUELA: ClubDeportivo[] = [
  // === Ciclismo ===
  { nombre: "Club Ciclista Caracas", tipo: "ciclismo", estado: "Distrito Capital" },
  { nombre: "Pedalea Venezuela", tipo: "ciclismo", estado: "Miranda" },
  { nombre: "Club MTB Mérida", tipo: "ciclismo", estado: "Mérida" },
  { nombre: "Cicloactivos Maracay", tipo: "ciclismo", estado: "Aragua" },
  { nombre: "Bicimaracaibo", tipo: "ciclismo", estado: "Zulia" },
  { nombre: "Club Ciclista Valencia", tipo: "ciclismo", estado: "Carabobo" },
  { nombre: "Rueda Libre Táchira", tipo: "ciclismo", estado: "Táchira" },
  { nombre: "Mountain Bike Lara", tipo: "ciclismo", estado: "Lara" },
  { nombre: "Ciclistas de Anzoátegui", tipo: "ciclismo", estado: "Anzoátegui" },
  { nombre: "Pedalea Bolívar", tipo: "ciclismo", estado: "Bolívar" },
  { nombre: "Club Ciclista Portuguesa", tipo: "ciclismo", estado: "Portuguesa" },
  { nombre: "BiciGuaira", tipo: "ciclismo", estado: "Vargas (La Guaira)" },
  { nombre: "CicloFalcón", tipo: "ciclismo", estado: "Falcón" },
  { nombre: "Mountain Riders Sucre", tipo: "ciclismo", estado: "Sucre" },
  { nombre: "BiciTrujillo", tipo: "ciclismo", estado: "Trujillo" },
  { nombre: "Rueda Yaracuy", tipo: "ciclismo", estado: "Yaracuy" },
  { nombre: "CicloNueva Esparta", tipo: "ciclismo", estado: "Nueva Esparta" },
  { nombre: "BiciBarinas", tipo: "ciclismo", estado: "Barinas" },
  { nombre: "Pedalea Cojedes", tipo: "ciclismo", estado: "Cojedes" },
  { nombre: "Club Ciclista Guárico", tipo: "ciclismo", estado: "Guárico" },
  { nombre: "BiciMonagas", tipo: "ciclismo", estado: "Monagas" },
  { nombre: "Rueda Delta", tipo: "ciclismo", estado: "Delta Amacuro" },
  { nombre: "Pedalea Amazonas", tipo: "ciclismo", estado: "Amazonas" },
  { nombre: "CicloApure", tipo: "ciclismo", estado: "Apure" },
  { nombre: "BiciMiranda", tipo: "ciclismo", estado: "Miranda" },

  // === Atletismo / Carreras ===
  { nombre: "Club de Corredores Caracas", tipo: "atletismo", estado: "Distrito Capital" },
  { nombre: "Runners Venezuela", tipo: "atletismo" },
  { nombre: "Maracay Runners", tipo: "atletismo", estado: "Aragua" },
  { nombre: "Valencia Running Club", tipo: "atletismo", estado: "Carabobo" },
  { nombre: "Maracaibo Runners", tipo: "atletismo", estado: "Zulia" },
  { nombre: "Mérida Trail Runners", tipo: "atletismo", estado: "Mérida" },
  { nombre: "Barquisimeto Corre", tipo: "atletismo", estado: "Lara" },
  { nombre: "Corredores del Táchira", tipo: "atletismo", estado: "Táchira" },
  { nombre: "Anzoátegui Runners", tipo: "atletismo", estado: "Anzoátegui" },
  { nombre: "Runners Bolívar", tipo: "atletismo", estado: "Bolívar" },
  { nombre: "Corredores Miranda", tipo: "atletismo", estado: "Miranda" },
  { nombre: "Sucre Running", tipo: "atletismo", estado: "Sucre" },
  { nombre: "Portuguesa Corre", tipo: "atletismo", estado: "Portuguesa" },
  { nombre: "Falcón Runners", tipo: "atletismo", estado: "Falcón" },
  { nombre: "Yaracuy Running", tipo: "atletismo", estado: "Yaracuy" },

  // === Multi-deporte ===
  { nombre: "VzlaBike and Run Team", tipo: "multi" },
  { nombre: "Team Venezuela Triatlón", tipo: "multi" },
  { nombre: "Deportistas Activos VE", tipo: "multi" },
  { nombre: "Federación Venezolana de Ciclismo", tipo: "ciclismo" },
  { nombre: "Federación Venezolana de Atletismo", tipo: "atletismo" },
];

// Opciones especiales del selector
export const CLUB_OPCIONES_ESPECIALES = [
  "Otro club (especificar)",
  "No encuentro mi club",
  "Sin club / Independiente",
] as const;

// ============================================================
// Filtro de clubes por disciplina del evento — el desplegable «Club o Team»
// de la inscripción solo ofrece clubes coherentes con el deporte configurado
// en el panel: un evento RUNNING (5K, 10K, 21K…) nunca mezcla clubes de
// ciclismo (Rueda Delta, CicloApure…) con los de atletismo, y un evento de
// ciclismo (ruta, MTB…) nunca mezcla clubes de running.
// ============================================================

/**
 * Disciplina del evento (Event.sportType del panel administrativo) → clubes
 * que aplican. Retorna la lista COMPLETA cuando la disciplina no es claramente
 * de una sola rama (triatlón, virtual, vacía o desconocida): esos eventos son
 * multi-disciplina y ven todos los clubes, como siempre.
 *  - running / trail / atletismo → clubes de ATLETISMO (+ multi-deporte)
 *  - ciclismo / mtb / mtb-ruta / cycling → clubes de CICLISMO (+ multi-deporte)
 * Los clubes "multi" (VzlaBike and Run Team…) siempre aplican: no pertenecen
 * a una sola rama.
 */
export function clubesParaDisciplina(
  sportType: string | null | undefined
): ClubDeportivo[] {
  const st = (sportType || "").toLowerCase().trim();
  let tipos: ClubDeportivo["tipo"][] | null = null;
  if (st === "running" || st === "trail" || st === "atletismo") {
    tipos = ["atletismo", "multi"];
  } else if (
    st === "ciclismo" ||
    st === "mtb" ||
    st === "mtb-ruta" ||
    st === "cycling"
  ) {
    tipos = ["ciclismo", "multi"];
  }
  if (!tipos) return CLUBES_VENEZUELA;
  return CLUBES_VENEZUELA.filter((c) => tipos.includes(c.tipo));
}

// ============================================================
// Departamentos de Colombia (32 departamentos + Bogotá D.C.)
// Usado en Mi Perfil: cuando el país guardado es Colombia, el campo
// «Departamento» ofrece este desplegable (Bogotá D.C. primero, es la
// entidad territorial capital). El resto de países usa campo de texto
// libre — nunca bloqueado.
// ============================================================

export const DEPARTAMENTOS_COLOMBIA: string[] = [
  "Bogotá D.C.",
  "Amazonas", "Antioquia", "Arauca", "Atlántico", "Bolívar", "Boyacá",
  "Caldas", "Caquetá", "Casanare", "Cauca", "Cesar", "Chocó", "Córdoba",
  "Cundinamarca", "Guainía", "Guaviare", "Huila", "La Guajira", "Magdalena",
  "Meta", "Nariño", "Norte de Santander", "Putumayo", "Quindío", "Risaralda",
  "San Andrés y Providencia", "Santander", "Sucre", "Tolima",
  "Valle del Cauca", "Vaupés", "Vichada",
];

// ============================================================
// Países de residencia (misma lista en el wizard de inscripción,
// Mi Perfil y la ficha editable del admin)
// ============================================================

export const PAISES_RESIDENCIA: string[] = [
  "Venezuela", "Argentina", "Aruba", "Bahamas", "Barbados", "Belice",
  "Bolivia", "Brasil", "Canadá", "Chile", "China", "Colombia",
  "Corea del Sur", "Costa Rica", "Cuba", "Curaçao", "Dominica",
  "Ecuador", "El Salvador", "España", "Estados Unidos", "Filipinas",
  "Francia", "Granada", "Grecia", "Guatemala", "Guyana", "Haití",
  "Honduras", "India", "Irlanda", "Italia", "Jamaica", "Japón",
  "México", "Nicaragua", "Nueva Zelanda", "Panamá", "Paraguay",
  "Perú", "Polonia", "Portugal", "Puerto Rico", "Reino Unido",
  "República Dominicana", "Rusia", "San Cristóbal y Nieves", "San Vicente y las Granadinas",
  "Santa Lucía", "Sint Maarten", "Surinam", "Trinidad y Tobago", "Turquía",
  "Uruguay", "Otro país",
];

/** País → código telefónico internacional (para auto-seleccionar el código) */
export const CODIGO_DEFAULT = "+58";

const CODIGO_POR_PAIS: Record<string, string> = {
  "Venezuela": "+58", "Colombia": "+57", "Estados Unidos": "+1",
  "Canadá": "+1", "España": "+34", "Chile": "+56", "Argentina": "+54",
  "Perú": "+51", "Ecuador": "+593", "Panamá": "+507", "México": "+52",
  "Brasil": "+55", "Bolivia": "+591", "Uruguay": "+598", "Paraguay": "+595",
  "Costa Rica": "+506", "Guatemala": "+502", "El Salvador": "+503",
  "Honduras": "+504", "Nicaragua": "+505", "Cuba": "+53", "Haití": "+509",
  "República Dominicana": "+1", "Puerto Rico": "+1", "Jamaica": "+1",
  "Trinidad y Tobago": "+1", "Barbados": "+1", "Bahamas": "+1",
  "Aruba": "+297", "Curaçao": "+599", "Sint Maarten": "+1",
  "Francia": "+33", "Reino Unido": "+44", "Italia": "+39",
  "Alemania": "+49", "Portugal": "+351", "Irlanda": "+353",
  "Grecia": "+30", "Polonia": "+48", "Rusia": "+7", "Turquía": "+90",
  "India": "+91", "China": "+86", "Japón": "+81", "Filipinas": "+63",
  "Nueva Zelanda": "+64", "Corea del Sur": "+82", "Guyana": "+592",
  "Surinam": "+597", "Belice": "+501",
};

export function codigoParaPais(pais: string | null | undefined): string {
  if (!pais) return CODIGO_DEFAULT;
  if (pais === "Otro país") return ""; // el usuario escribe el "+código" a mano
  return CODIGO_POR_PAIS[pais] || CODIGO_DEFAULT;
}

/**
 * Selector de código internacional del teléfono: códigos únicos ordenados por
 * uso en la comunidad VBR (Venezuela primero). "" = Otro código (el usuario
 * escribe el número completo con su "+código" a mano).
 */
export const CODIGOS_TELEFONO: { codigo: string; label: string }[] = [
  { codigo: "+58", label: "+58 Venezuela" },
  { codigo: "+57", label: "+57 Colombia" },
  { codigo: "+1", label: "+1 EE. UU. / Canadá / Caribe" },
  { codigo: "+34", label: "+34 España" },
  { codigo: "+56", label: "+56 Chile" },
  { codigo: "+54", label: "+54 Argentina" },
  { codigo: "+51", label: "+51 Perú" },
  { codigo: "+593", label: "+593 Ecuador" },
  { codigo: "+507", label: "+507 Panamá" },
  { codigo: "+52", label: "+52 México" },
  { codigo: "+55", label: "+55 Brasil" },
  { codigo: "+591", label: "+591 Bolivia" },
  { codigo: "+598", label: "+598 Uruguay" },
  { codigo: "+595", label: "+595 Paraguay" },
  { codigo: "+506", label: "+506 Costa Rica" },
  { codigo: "+502", label: "+502 Guatemala" },
  { codigo: "+503", label: "+503 El Salvador" },
  { codigo: "+504", label: "+504 Honduras" },
  { codigo: "+505", label: "+505 Nicaragua" },
  { codigo: "+509", label: "+509 Haití" },
  { codigo: "+53", label: "+53 Cuba" },
  { codigo: "+297", label: "+297 Aruba" },
  { codigo: "+599", label: "+599 Curaçao" },
  { codigo: "+44", label: "+44 Reino Unido" },
  { codigo: "+33", label: "+33 Francia" },
  { codigo: "+39", label: "+39 Italia" },
  { codigo: "+49", label: "+49 Alemania" },
  { codigo: "+351", label: "+351 Portugal" },
  { codigo: "+91", label: "+91 India" },
  { codigo: "+86", label: "+86 China" },
  { codigo: "+81", label: "+81 Japón" },
  { codigo: "+90", label: "+90 Turquía" },
  { codigo: "", label: "Otro código" },
];

/**
 * Divide un teléfono guardado en { codigo, numero }: si trae prefijo
 * internacional ("+58 412-1234567") lo extrae; si no, usa el código indicado
 * (default Venezuela). El numero queda listo para el input.
 */
export function splitTelefono(
  tel: string | null | undefined,
  fallbackCodigo: string = CODIGO_DEFAULT
): { codigo: string; numero: string } {
  const raw = (tel || "").trim();
  if (!raw) return { codigo: fallbackCodigo, numero: "" };
  const m = raw.match(/^\+(\d{1,4})\s*(.+)$/);
  if (m) return { codigo: `+${m[1]}`, numero: m[2].trim() };
  if (raw.startsWith("+")) return { codigo: "", numero: raw };
  return { codigo: fallbackCodigo, numero: raw };
}

/**
 * Une código + número en el teléfono completo que se guarda en BD:
 * "+58 412-1234567". Sin número → "". Si el número ya trae "+", se respeta
 * tal cual (código "Otro" escrito a mano).
 */
export function joinTelefono(codigo: string, numero: string): string {
  const num = (numero || "").trim();
  if (!num) return "";
  if (num.startsWith("+")) return num;
  const cod = (codigo || "").trim();
  return cod ? `${cod} ${num}` : num;
}

// ============================================================
// Tipos de documento de identidad (selector V/E/P/Otro)
// ============================================================

export interface TipoDocumento {
  /** Valor que se guarda en documentType (Runner/Registration) */
  value: "CEDULA" | "EXTRANJERO" | "PASAPORTE" | "OTRO";
  label: string;
  /** Letra que se antepone al número si el usuario escribe solo dígitos */
  letra: string;
}

export const TIPOS_DOCUMENTO: TipoDocumento[] = [
  { value: "CEDULA", label: "V Venezolano", letra: "V" },
  { value: "EXTRANJERO", label: "E Extranjero", letra: "E" },
  { value: "PASAPORTE", label: "P Pasaporte", letra: "P" },
  { value: "OTRO", label: "Otro", letra: "" },
];

/** Placeholder del número de documento según el tipo elegido */
export function placeholderDocumento(tipo: string): string {
  if (tipo === "PASAPORTE") return "Ej. AB123456";
  if (tipo === "EXTRANJERO") return "E-12345678";
  if (tipo === "OTRO") return "Número de documento";
  return "V-12345678";
}

// ============================================================
// Tallas de franela
// ============================================================

export const TALLAS_FRANELA = [
  { value: "XS", label: "XS — Extra Small" },
  { value: "S", label: "S — Small" },
  { value: "M", label: "M — Medium" },
  { value: "L", label: "L — Large" },
  { value: "XL", label: "XL — Extra Large" },
  { value: "XXL", label: "XXL — Double Extra Large" },
] as const;

// ============================================================
// Métodos de pago
// ============================================================

export interface MetodoPago {
  id: string;
  label: string;
  descripcion: string;
  moneda: "USD" | "Bs" | "ambos";
  requiereReferencia: boolean;
  requiereComprobante: boolean;
}

export const METODOS_PAGO: MetodoPago[] = [
  {
    id: "transferencia",
    label: "Transferencia Bancaria Nacional (Bs)",
    descripcion: "Transferencia en Bolívares a cuenta bancaria venezolana",
    moneda: "Bs",
    requiereReferencia: true,
    requiereComprobante: true,
  },
  {
    id: "movil",
    label: "Pago Móvil (Bs)",
    descripcion: "Pago móvil en Bolívares",
    moneda: "Bs",
    requiereReferencia: true,
    requiereComprobante: false,
  },
  {
    id: "divisas",
    label: "Depósito en Divisas (USD)",
    descripcion: "Depósito en dólares en cuenta extranjera",
    moneda: "USD",
    requiereReferencia: true,
    requiereComprobante: true,
  },
  {
    id: "zelle",
    label: "Zelle (USD)",
    descripcion: "Transferencia vía Zelle en dólares",
    moneda: "USD",
    requiereReferencia: true,
    requiereComprobante: false,
  },
  {
    id: "binance",
    label: "Binance (USDT)",
    descripcion: "Transferencia cripto vía Binance Pay en USDT",
    moneda: "USD",
    requiereReferencia: true,
    requiereComprobante: false,
  },
  {
    id: "cashea",
    label: "Cashea (cuotas)",
    descripcion:
      "Paga la inicial de tu inscripción con Cashea y sube el comprobante de la operación",
    moneda: "Bs",
    requiereReferencia: true,
    requiereComprobante: true,
  },
];
