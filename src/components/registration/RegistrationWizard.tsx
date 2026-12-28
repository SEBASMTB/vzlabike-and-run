"use client";

import { useState, useEffect, useMemo, useCallback, useRef, Fragment } from "react";
import { motion, AnimatePresence } from "framer-motion";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectLabel,
  SelectGroup,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Checkbox } from "@/components/ui/checkbox";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { FileUpload } from "@/components/ui/file-upload";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  ESTADOS_VENEZUELA,
  PARENTESCOS,
  CLUBES_VENEZUELA,
  CLUB_OPCIONES_ESPECIALES,
  clubesParaDisciplina,
  type ClubDeportivo,
  METODOS_PAGO,
  PAISES_RESIDENCIA,
  CODIGOS_TELEFONO,
  CODIGO_DEFAULT,
  codigoParaPais,
  splitTelefono,
  joinTelefono,
  TIPOS_DOCUMENTO,
  placeholderDocumento,
  type MetodoPago,
} from "@/lib/venezuela-data";
import {
  shirtSizeOptionsForEvent,
  shirtSizeValuesForEvent,
  type ShirtSizeOption,
} from "@/lib/shirt-sizes";
import { finalizeDocument, inferDocumentType } from "@/lib/cedula";
import {
  accountLabel,
  accountLines,
  parsePaymentAccounts,
  parsePaymentMethodsEnabled,
  type PaymentAccount,
} from "@/lib/payment-accounts";
import { useToast } from "@/hooks/use-toast";
import { formatEventDateLong } from "@/lib/date-utils";
import { esSportCiclismo } from "@/lib/reglamento";
import { calculateAge, edadTexto, filtrarAlternativasMTB, notaAlternativaMTB, rangoEdadDesdeCategorias, tipoCategoriaEspecialMTB } from "@/lib/categories";
import { JerseySizeGuide } from "@/components/JerseySizeGuide";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { OrderSummary } from "./OrderSummary";
import {
  defaultDiscapacidadRow,
  DISCAPACIDAD_LABEL,
  poolForRunner,
} from "@/lib/discapacidad";
import { User, MapPin, Users, Shirt, CreditCard, ChevronLeft, ChevronRight, Check, AlertCircle, DollarSign, Info, ArrowLeft, Pencil, Lock, Smartphone, Wallet, Banknote, Hash, Building2, ShieldCheck, Route, Heart, PartyPopper, Accessibility, Calendar, Trophy, Phone, Mail, Printer, UserCheck, KeyRound, Landmark, Coins, HandCoins, BookOpen, type LucideIcon } from "lucide-react";
import { VbrLoader } from "@/components/VbrLoader";
import {
  TurnstileWidget,
  TURNSTILE_ENABLED_CLIENT,
  type TurnstileWidgetHandle,
} from "@/components/TurnstileWidget";

// ============================================================
// Types
// ============================================================

interface RegEvent {
  id: string;
  title: string;
  slug: string;
  date: string;
  price: number;
  /** Moneda base del evento (tasa BCV): 'USD' | 'EUR' */
  currency?: string;
  hasShirt: boolean;
  hasShirtOption: string; // INCLUDED, OPTIONAL, NONE
  shirtPrice: number | null;
  sportType: string;
  location: string;
  /** El evento incluye maillot/jersey (Ajuste FIT) → muestra selector de talla + guía */
  includesJersey?: boolean;
  /** JSON string de cuentas de destino de pago (Pago Móvil, Zelle, Binance…) */
  paymentAccounts?: string | PaymentAccount[];
  /** Métodos y pasarelas habilitados PARA ESTE EVENTO (selección manual del
      organizador): JSON array de ids. "" = sin selección explícita (eventos
      legados) → el wizard muestra el catálogo completo, como siempre */
  paymentMethodsEnabled?: string;
  /** Tallas de franela/prenda habilitadas PARA ESTE EVENTO (selección manual
      del organizador, Módulo 6 · Kit): JSON array del catálogo maestro.
      "" = evento legado sin configuración → fallback clásico sin fallar
      (franela XS–XXL, maillot XS–3XL) */
  shirtSizesEnabled?: string;
  /** Pestañas de distancia (vacío = modo clásico sin distancias) */
  distances?: RegDistance[];
  /** Regla de cálculo de la EDAD DE COMPETENCIA del evento:
   *  'calendar_year' (default) = año del evento − año de nacimiento
   *  (la edad que el participante cumple durante el año de la carrera,
   *  hasta el 31 de diciembre); 'event_day' = edad exacta al día del
   *  evento. Rige la asignación de categoría y el bloqueo por edad. */
  ageCalcMode?: string;
}

interface RegCategory {
  id: string;
  name: string;
  gender: string;
  minAge: number;
  maxAge: number;
  price: number;
  /** Pestaña de distancia a la que pertenece (null = general del evento) */
  distanceId?: string | null;
  /** Categoría Discapacidad de su pestaña (solo se asigna si el corredor la declara) */
  isDiscapacidad?: boolean;
  /** Modalidad de la fila: 'INDIVIDUAL' | 'DUPLA' — rige el pool de duplas */
  modality?: string;
}

/** Pestaña de distancia del evento (con cupos vivos y "agotada") */
export interface RegDistance {
  id: string;
  label: string;
  distanceKm: number | null;
  isRecreativa?: boolean;
  maxParticipants: number;
  price: number;
  priceBs?: number;
  /** Moneda de la pestaña ('' = hereda del evento): 'USD' | 'EUR' */
  currency?: string;
  taken?: number;
  remaining?: number | null;
  soldOut?: boolean;
  categoryCount?: number;
  /** Categoría Discapacidad habilitada en esta pestaña → el Paso 2 muestra la casilla */
  discapacidad?: boolean;
  /** Modalidad/disciplina de la pestaña ("Triatlón", "Duatlón"…; '' = la del evento) */
  modalidad?: string;
}

/** Perfil del atleta devuelto por /api/runners/lookup */
interface RunnerProfile {
  cedula: string;
  documentType?: string;
  pais?: string;
  nombres: string;
  apellidos: string;
  fechaNacimiento: string;
  genero: string;
  email: string | null;
  telefono: string | null;
  estado: string | null;
  ciudad: string | null;
  team: string | null;
  tallaFranela: string | null;
  contactoEmergenciaNombre: string | null;
  contactoEmergenciaTelefono: string | null;
  contactoEmergenciaParentesco: string | null;
}

interface RegFormData {
  registrationType: "self" | "other";
  // Tipo de documento del titular: "CEDULA" (V) | "EXTRANJERO" (E) |
  // "PASAPORTE" (P) | "OTRO"
  documentType: string;
  cedula: string;
  nombres: string;
  apellidos: string;
  fechaNacimiento: string;
  email: string;
  // Teléfono COMPLETO con prefijo internacional ("+58 412-1234567") —
  // phoneCode es el código elegido en el selector ("" = Otro código)
  phoneCode: string;
  telefono: string;
  genero: string;
  // Ubicación internacional: país + estado/provincia + ciudad
  pais: string;
  estado: string;
  ciudad: string;
  emergName: string;
  emergPhone: string;
  emergRelation: string;
  club: string;
  clubOtro: string;
  distanceId: string; // Pestaña de distancia elegida (vacío si el evento no tiene)
  categoryId: string;
  /** Persona con discapacidad (solo si la distancia elegida la tiene habilitada) */
  discapacidad: boolean;
  shirtSize: string;
  jerseySize: string; // Talla del maillot/jersey (Ajuste FIT) cuando el evento lo incluye
  paymentMethod: string;
  paymentRef: string;
  // Banco EMISOR del Pago Móvil (obligatorio solo con Pago Móvil)
  paymentBank: string;
  paymentProof: string; // base64
  // ── Dupla (integrante 2) — solo se usan con modalidad dupla activa ──
  partnerCedula: string;
  // Tipo de documento del integrante 2: "CEDULA" | "PASAPORTE"
  partnerDocumentType: string;
  partnerNombres: string;
  partnerApellidos: string;
  partnerFechaNacimiento: string;
  partnerGenero: string;
  partnerEmail: string;
  partnerTelefono: string;
  partnerShirtSize: string;
  partnerJerseySize: string; // "" = no desea maillot (declinable en el Paso 2)
}

interface RegistrationWizardProps {
  event: RegEvent;
  categories: RegCategory[];
  /**
   * Perfil del atleta con sesión iniciada (de /api/auth/me). Si viene,
   * el formulario nace auto-completado con la ficha vinculada por cédula:
   * el corredor entra al wizard con sus datos ya cargados, sin rellenar
   * nada. Puede vaciar el formulario con "Inscribir a un tercero".
   */
  sessionRunner?: RunnerProfile | null;
}

// ============================================================
// Constants
// ============================================================

/** Flujo de inscripción VBRWorks: 3 pasos claros y secuenciales */
const STEPS: { id: number; label: string; shortLabel: string; icon: LucideIcon }[] = [
  { id: 1, label: "Datos del Corredor", shortLabel: "Datos", icon: User },
  { id: 2, label: "Categoría y Talla", shortLabel: "Categoría", icon: Trophy },
  { id: 3, label: "Pago", shortLabel: "Pago", icon: CreditCard },
];

const TOTAL_STEPS = STEPS.length;

const GENDERS = [
  { value: "M", label: "Masculino" },
  { value: "F", label: "Femenino" },
];

/**
 * Categorías de dupla/pareja: se detectan por NOMBRE de la categoría
 * (ej. "Dupla Mixta", "Dupla Familiar", "Pareja Elite"). En modalidad dupla
 * el formulario SOLO ofrece estas categorías y las deja ELEGIR — jamás
 * asigna categorías individuales (ej. "Organismos de Seguridad del Estado").
 */
const DUPLA_CATEGORY_RE = /dupla|pareja/i;

function isDuplaCategoryName(name: string): boolean {
  return DUPLA_CATEGORY_RE.test(name);
}

const PAYMENT_ICONS: Record<string, LucideIcon> = {
  transferencia: Banknote,
  movil: Smartphone,
  divisas: DollarSign,
  zelle: Wallet,
  binance: Coins,
  cashea: HandCoins,
};

/** Tipos de documento de identidad aceptados (V/E/P/Otro — lib compartida) */

// ── Validación de identidad (modalidad "Para mí" con sesión iniciada) ──
// El documento escrito debe coincidir con el de la ficha vinculada a la
// sesión; si no, el corredor está inscribiendo a OTRA persona y debe usar
// «Para otra persona». Se toleran prefijos (V-, E-) y puntuación al
// comparar: "V-12345678" y "12345678" son el mismo documento.

/** Claves de identidad de un documento: normalizado y solo-dígitos */
function docIdentityKeys(value: string): Set<string> {
  const norm = value.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  const keys = new Set<string>();
  if (!norm) return keys;
  keys.add(norm);
  const digits = norm.replace(/\D/g, "");
  if (digits.length >= 5) keys.add(digits);
  return keys;
}

/** ¿El documento escrito pertenece a la ficha de la sesión? */
function isOwnSessionDoc(typed: string, sessionDoc: string): boolean {
  const typedKeys = docIdentityKeys(typed);
  if (typedKeys.size === 0) return false;
  const sessionKeys = docIdentityKeys(sessionDoc);
  for (const k of typedKeys) {
    if (sessionKeys.has(k)) return true;
  }
  return false;
}

/** Aviso claro al intentar inscribir a un tercero bajo "Para mí" */
function identityMismatchMessage(sessionDoc: string): string {
  return `Este documento no coincide con tu sesión iniciada (Documento ${sessionDoc}). Con «Para mí» solo puedes inscribirte a TI mismo/a — para inscribir a otra persona selecciona «Para otra persona» en Modalidad de inscripción, o esa persona puede crear su propia cuenta e inscribirse desde su sesión.`;
}

/**
 * Bancos ACTIVOS de Venezuela (código interbancario SCCE/BCV + nombre).
 * Selector buscable/filtrable del Banco EMISOR en Pago Móvil: el corredor
 * busca por nombre O por código (ej. "Banesco" o "0134").
 */
const BANCOS_VENEZUELA: { codigo: string; nombre: string }[] = [
  { codigo: "0102", nombre: "Banco de Venezuela" },
  { codigo: "0104", nombre: "Banco Venezolano de Crédito" },
  { codigo: "0105", nombre: "Banco Mercantil" },
  { codigo: "0108", nombre: "BBVA Provincial" },
  { codigo: "0114", nombre: "Bancaribe" },
  { codigo: "0115", nombre: "Banco Exterior" },
  { codigo: "0116", nombre: "Banco Occidental de Descuento (BOD)" },
  { codigo: "0128", nombre: "Banco Caroní" },
  { codigo: "0134", nombre: "Banesco" },
  { codigo: "0137", nombre: "Banco Sofitasa" },
  { codigo: "0138", nombre: "Banco Plaza" },
  { codigo: "0146", nombre: "Bangente" },
  { codigo: "0151", nombre: "BFC Banco Fondo Común" },
  { codigo: "0156", nombre: "100% Banco" },
  { codigo: "0157", nombre: "DelSur Banco Universal" },
  { codigo: "0163", nombre: "Banco del Tesoro" },
  { codigo: "0166", nombre: "Banco Agrícola de Venezuela" },
  { codigo: "0168", nombre: "Bancrecer" },
  { codigo: "0169", nombre: "Mi Banco (R4)" },
  { codigo: "0171", nombre: "Banco Activo" },
  { codigo: "0172", nombre: "Bancamiga" },
  { codigo: "0174", nombre: "Banplus" },
  { codigo: "0175", nombre: "Banco Bicentenario (BDT)" },
  { codigo: "0177", nombre: "BANFANB" },
  { codigo: "0178", nombre: "Banco N58" },
  { codigo: "0191", nombre: "Banco Nacional de Crédito (BNC)" },
];

/**
 * Bancos de EE. UU. más frecuentes para Zelle y Depósito en Divisas (USD).
 * Lista práctica y buscable para el Banco de ORIGEN del pago; el ítem
 * "Otro (especificar)" despliega un campo libre para cualquier banco no
 * listado (incluye bancos de otros países: República Dominicana, Colombia…).
 */
const BANCOS_USA: string[] = [
  "Chase",
  "Bank of America",
  "Wells Fargo",
  "Citi",
  "Capital One",
  "PNC Bank",
  "TD Bank",
  "U.S. Bank",
  "Truist",
  "Regions Bank",
  "Fifth Third Bank",
  "Citizens Bank",
  "KeyBank",
  "Navy Federal Credit Union",
  "USAA",
  "Ally Bank",
  "Discover Bank",
  "American Express National Bank",
  "Santander (EE. UU.)",
  "HSBC (EE. UU.)",
];

/**
 * Países del selector de residencia (Venezuela primero; incluye toda América,
 * el Caribe y los principales países de Europa, Asia, África y Oceanía).
 * La lista vive en @/lib/venezuela-data (PAISES_RESIDENCIA) para que Mi
 * Perfil y la ficha del admin usen EXACTAMENTE la misma.
 */

const EMPTY_FORM: RegFormData = {
  registrationType: "self",
  documentType: "CEDULA",
  cedula: "",
  nombres: "",
  apellidos: "",
  fechaNacimiento: "",
  email: "",
  phoneCode: CODIGO_DEFAULT,
  telefono: "",
  genero: "",
  pais: "Venezuela",
  estado: "",
  ciudad: "",
  emergName: "",
  emergPhone: "",
  emergRelation: "",
  club: "",
  clubOtro: "",
  distanceId: "",
  categoryId: "",
  discapacidad: false,
  shirtSize: "",
  jerseySize: "",
  paymentMethod: "",
  paymentRef: "",
  paymentBank: "",
  paymentProof: "",
  partnerCedula: "",
  partnerDocumentType: "CEDULA",
  partnerNombres: "",
  partnerApellidos: "",
  partnerFechaNacimiento: "",
  partnerGenero: "",
  partnerEmail: "",
  partnerTelefono: "",
  partnerShirtSize: "",
  partnerJerseySize: "",
};

/** Comprobante completo que muestra la pantalla de éxito */
interface ReceiptData {
  registrationId?: string;
  categoryName: string;
  distanceLabel?: string;
  categoryPrice: number;
  shirtSize: string;
  jerseySize: string;
  shirtExtraUSD: number;
  totalUSD: number;
  totalBs: number | null;
  bcvRate: number | null;
  /** Divisa del monto congelado ('USD' | 'EUR') */
  currency?: string;
  paymentMethodLabel: string;
  paymentRef: string;
  /** Banco EMISOR del Pago Móvil (solo si aplica) */
  paymentBank?: string;
  email: string;
  telefono: string;
  fechaNacimiento: string; // DD/MM/YYYY
  edad: number | null;
  genero: string;
  /** Inscrito en la categoría Discapacidad de su distancia (edad real intacta) */
  discapacidad: boolean;
  estado: string;
  ciudad: string;
  club: string;
  emergName: string;
  emergPhone: string;
  emergRelation: string;
  /** true = inscripción en DUPLA (2 filas enlazadas) */
  isDupla: boolean;
  /** Integrante 2 de la dupla (solo con isDupla) */
  partnerName: string;
  partnerCedula: string;
  partnerFechaNacimiento: string;
  partnerEdad: number | null;
  partnerShirtSize: string;
  /** Documento canónico del titular (con letra del tipo) — declaración legal */
  cedulaTitular: string;
  /** ISO del momento en que el SERVIDOR registró la aceptación (createdAt) */
  aceptadoEnIso: string;
}

// ============================================================
// Date helpers
// ============================================================

/** Parse DD/MM/YYYY into a Date */
function parseDDMMYYYY(str: string): Date | null {
  if (!str) return null;
  const m = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return null;
  const d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  return isNaN(d.getTime()) ? null : d;
}

/** Parse any date string (DD/MM/YYYY, YYYY-MM-DD or native) */
function parseAnyDate(str: string): Date | null {
  if (!str) return null;
  const ddmmyyyy = parseDDMMYYYY(str);
  if (ddmmyyyy) return ddmmyyyy;
  // Try YYYY-MM-DD
  const isoMatch = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (isoMatch) {
    const d = new Date(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3]));
    if (!isNaN(d.getTime())) return d;
  }
  const native = new Date(str);
  return isNaN(native.getTime()) ? null : native;
}

/** Convert a Date into YYYY-MM-DD for input[type=date] */
function toInputDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Convert a Date into DD/MM/YYYY for the API */
function toDisplayDate(d: Date): string {
  const day = String(d.getDate()).padStart(2, "0");
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const y = d.getFullYear();
  return `${day}/${m}/${y}`;
}

/** ISO → «DD/MM/YYYY · HH:MM» (hora local del atleta) para la DECLARACIÓN
 *  DE ACEPTACIÓN del recibo — evidencia exacta del momento de la aceptación. */
function formatoFechaHoraAceptacion(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${toDisplayDate(d)} · ${hh}:${mm}`;
}

/** Calculate full years of age from a birth date (edad real de HOY —
 *  sanity de la fecha: futura, <5, >100). La EDAD DE COMPETENCIA que rige
 *  categorías y bloqueos se calcula aparte con calculateAge() según la
 *  regla del evento (ageCalcMode). */
function calcAge(birth: Date): number {
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const m = today.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) age--;
  return age;
}

/** ISO / cualquier fecha → YYYY-MM-DD sin corrimientos de zona horaria */
function isoToInputDate(iso: string): string {
  if (!iso) return "";
  // Slice directo evita el off-by-one de new Date("...") en UTC-4
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  const d = parseAnyDate(iso);
  return d ? toInputDate(d) : "";
}

/** Parentesco guardado → opción del catálogo PARENTESCOS del wizard.
 *
 *  Fichas legadas pueden guardar texto libre fuera del catálogo actual
 *  (ej. «Esposa», «Hermano», «Abuela» en lugar de «Esposa/o», «Hermano/a»,
 *  «Abuelo/a»). Un valor fuera de catálogo dejaría el Select en blanco y
 *  el dato del contacto de emergencia se perdería visualmente. Cadena de
 *  tolerancia: exacto → sin mayúsculas → raíz del catálogo antes del «/»
 *  («Hermano» → «Hermano/a») → variante de género por prefijo
 *  («Abuela» empieza por «Abuelo» → «Abuelo/a») → vacío (el corredor
 *  re-selecciona; jamás se inventa una relación). */
function mapParentescoGuardado(valor: string | null | undefined): string {
  const v = (valor || "").trim();
  if (!v) return "";
  if (PARENTESCOS.some((p) => p === v)) return v;
  const lower = v.toLowerCase();
  const exacto = PARENTESCOS.find((p) => p.toLowerCase() === lower);
  if (exacto) return exacto;
  const porRaiz = PARENTESCOS.find(
    (p) => (p.split("/")[0] || "").toLowerCase() === lower
  );
  if (porRaiz) return porRaiz;
  const porPrefijo = PARENTESCOS.find(
    (p) =>
      lower.startsWith((p.split("/")[0] || "").toLowerCase()) &&
      (p.split("/")[0] || "").length >= 4
  );
  if (porPrefijo) return porPrefijo;
  return "";
}

/** team del Runner → valores del Select de club del wizard.
 *
 *  `clubesPermitidos`: listado YA FILTRADO por la disciplina del evento
 *  (clubesParaDisciplina(event.sportType)). Un team guardado que pertenece a
 *  otra disciplina (ej. club de ciclismo en una carrera running) NO está en
 *  el Select filtrado → cae en «Otro club (especificar)» con el nombre
 *  conservado en el campo de texto: el dato nunca desaparece. */
function mapClubToForm(
  team: string,
  clubesPermitidos: ClubDeportivo[] = CLUBES_VENEZUELA
): { club: string; clubOtro: string } {
  if (!team) return { club: "", clubOtro: "" };
  if (CLUB_OPCIONES_ESPECIALES.some((c) => c === team))
    return { club: team, clubOtro: "" };
  if (clubesPermitidos.some((c) => c.nombre === team)) return { club: team, clubOtro: "" };
  return { club: CLUB_OPCIONES_ESPECIALES[0], clubOtro: team };
}

/** Perfil guardado del atleta → campos del formulario (editable siempre).
 *  `clubesPermitidos`: clubes filtrados por la disciplina del evento (el team
 *  guardado que no aplica para ESTA carrera cae en «Otro club (especificar)»). */
function runnerLookupToForm(
  runner: RunnerProfile,
  clubesPermitidos?: ClubDeportivo[],
  // Tallas habilitadas del evento: el autollenado SOLO propone la talla
  // guardada del perfil si ESTE evento la ofrece (catálogo por evento)
  tallasPermitidas: string[] = shirtSizeValuesForEvent(null, false)
): Partial<RegFormData> {
  const clubMap = mapClubToForm(runner.team || "", clubesPermitidos);
  // Código telefónico: si el teléfono guardado trae prefijo "+" se extrae;
  // si no, se deriva del país guardado del atleta
  const telSplit = splitTelefono(runner.telefono, "");
  return {
    nombres: runner.nombres || "",
    apellidos: runner.apellidos || "",
    // Tipo de documento: PASAPORTE guardado manda; el resto se infiere de la
    // letra de la cédula (V→CEDULA, E→EXTRANJERO, otra letra→OTRO)
    documentType:
      runner.documentType === "PASAPORTE"
        ? "PASAPORTE"
        : inferDocumentType(runner.cedula),
    pais: runner.pais || "Venezuela",
    fechaNacimiento: isoToInputDate(runner.fechaNacimiento || ""),
    email: runner.email || "",
    telefono: runner.telefono || "",
    phoneCode: telSplit.codigo || codigoParaPais(runner.pais),
    genero:
      runner.genero === "F" ? "F" : runner.genero === "M" ? "M" : "",
    estado: ESTADOS_VENEZUELA.some((e) => e.nombre === runner.estado)
      ? runner.estado || ""
      : runner.estado || "",
    ciudad: runner.ciudad || "",
    emergName: runner.contactoEmergenciaNombre || "",
    emergPhone: runner.contactoEmergenciaTelefono || "",
    emergRelation: mapParentescoGuardado(runner.contactoEmergenciaParentesco),
    club: clubMap.club,
    clubOtro: clubMap.clubOtro,
    shirtSize:
      runner.tallaFranela && tallasPermitidas.includes(runner.tallaFranela)
        ? runner.tallaFranela
        : "",
  };
}

/** Perfil guardado → campos del INTEGRANTE 2 de la dupla */
function runnerLookupToPartnerForm(
  runner: RunnerProfile,
  // Tallas habilitadas del evento (mismo criterio que el titular)
  tallasPermitidas: string[] = shirtSizeValuesForEvent(null, false)
): Partial<RegFormData> {
  return {
    partnerNombres: runner.nombres || "",
    partnerApellidos: runner.apellidos || "",
    partnerDocumentType:
      runner.documentType === "PASAPORTE"
        ? "PASAPORTE"
        : inferDocumentType(runner.cedula),
    partnerFechaNacimiento: isoToInputDate(runner.fechaNacimiento || ""),
    partnerEmail: runner.email || "",
    partnerTelefono: runner.telefono || "",
    partnerGenero:
      runner.genero === "F" ? "F" : runner.genero === "M" ? "M" : "",
    partnerShirtSize:
      runner.tallaFranela && tallasPermitidas.includes(runner.tallaFranela)
        ? runner.tallaFranela
        : "",
  };
}

// ============================================================
// Component
// ============================================================

export function RegistrationWizard({
  event,
  categories,
  sessionRunner,
}: RegistrationWizardProps) {
  const [currentStep, setCurrentStep] = useState<number>(1);
  const [submitting, setSubmitting] = useState<boolean>(false);
  // ── Verificación humana OBLIGATORIA (Cloudflare Turnstile) ──
  // El widget se muestra en el Paso 3 (junto a «Finalizar Inscripción»); el
  // token viaja con el payload y el servidor lo valida con siteverify
  // (fail-closed) en /register y /register-dupla. Token de UN solo uso: se
  // reinicia tras cada rechazo del servidor para pedir uno fresco.
  const [captchaToken, setCaptchaToken] = useState("");
  const captchaRef = useRef<TurnstileWidgetHandle | null>(null);
  const [waiverAccepted, setWaiverAccepted] = useState<boolean>(false);
  // Aceptación del REGLAMENTO GENERAL DE COMPETENCIA del evento (check
  // obligatorio del Paso 3, junto a la Liberación). El servidor exige esta
  // aceptación y guarda versión+snapshot del reglamento por inscripción.
  const [reglamentoAccepted, setReglamentoAccepted] = useState<boolean>(false);
  const [errors, setErrors] = useState<Partial<Record<keyof RegFormData | "waiverAccepted" | "reglamentoAccepted", string>>>({});
  const [successData, setSuccessData] = useState<ReceiptData | null>(null);

  // Datos guardados del atleta (tabla Runner): se cargan al escribir la cédula
  const [lookupInfo, setLookupInfo] = useState<{ nombre: string } | null>(null);
  const lookupTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastLookupCedula = useRef<string>("");
  // Ronda de lookup vigente: cada búsqueda lanzada incrementa el contador y
  // SOLO la última ronda puede escribir en el formulario. Al cambiar de
  // modalidad o al borrar la cédula se incrementa SIN lanzar búsqueda, lo
  // que invalida cualquier respuesta en vuelo de la persona anterior — así
  // los datos del usuario logueado nunca reaparecen sobre «Para otra
  // persona» ni se cruzan fichas tras un cambio rápido de modalidad.
  const lookupSeq = useRef(0);

  // ── Modalidad DUPLA (2 integrantes que compiten juntos) ──
  // Con dupla activa: el integrante 2 se valida igual que el principal
  // (lookup por cédula, edad en vivo), la categoría debe ser compatible con
  // AMBOS, el cobro es por persona (2 × precio) con UN pago compartido y
  // cada integrante recibe SU dorsal al aprobarse.
  const [duplaMode, setDuplaMode] = useState<boolean>(false);
  const [partnerLookupInfo, setPartnerLookupInfo] = useState<{ nombre: string } | null>(null);
  const partnerLookupTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastPartnerLookupCedula = useRef<string>("");
  // Ronda de lookup vigente del INTEGRANTE 2 (misma regla que lookupSeq)
  const partnerLookupSeq = useRef(0);

  // ── Validación TEMPRANA de cédula duplicada (Paso 1, onBlur/debounce) ──
  // Consulta al servidor en cuanto el usuario escribió su documento si ya
  // existe una inscripción con esa cédula EN ESTE EVENTO. Si existe, se
  // muestra la alerta clara INMEDIATAMENTE y se BLOQUEA el avance (el
  // «Continuar» no pasa de Paso 1) — antes el aviso solo llegaba al final,
  // después de llenar todo y subir el comprobante.
  // Estados: idle (sin problema/pendiente) · checking (consultando) ·
  // dup (BLOQUEA) · error (fallo de red → NO bloquea: el servidor sigue
  // siendo la autoridad final en el envío).
  type DupCheckEstado = "idle" | "checking" | "dup" | "error";
  const [dupCedula, setDupCedula] = useState<DupCheckEstado>("idle");
  const [dupPartner, setDupPartner] = useState<DupCheckEstado>("idle");

  const [bcvRates, setBcvRates] = useState<{
    USD: number | null;
    EUR: number | null;
    COP: number | null;
  }>({
    USD: null,
    EUR: null,
    COP: null,
  });
  const [bcvSource, setBcvSource] = useState<string | null>(null);
  const [rateLoading, setRateLoading] = useState<boolean>(true);

  const [formData, setFormData] = useState<RegFormData>({
    ...EMPTY_FORM,
  });

  const { toast } = useToast();

  // ── Clubes del desplegable «Club o Team» filtrados por la DISCIPLINA del
  // evento (panel administrativo): running/trail → solo atletismo + multi;
  // ciclismo/mtb → solo ciclismo + multi; triatlón/virtual/desconocida →
  // lista completa, como siempre. El corredor nunca busca entre clubes de
  // deportes que no corresponden a la carrera que va a correr.
  const clubesEvento = clubesParaDisciplina(event.sportType);

  // ─── ORDEN EXACTO (sin precargar datos de sesión) ───
  // El formulario SIEMPRE arranca limpio pidiendo primero la CÉDULA —
  // aunque haya sesión iniciada. Al escribirla, el lookup por cédula carga
  // los datos guardados (los del atleta vinculado a esa cuenta) y SOLO
  // ENTONCES se despliegan los datos personales y se calcula la edad.
  // Nada se rellena antes: cero datos precargados en pantalla.
  // Excepción: al REGRESAR a «Para mí» desde «Para otra persona» (o desde
  // la dupla) los datos del usuario logueado se recargan automáticamente
  // desde su ficha de sesión — el titular vuelve a ser el propio atleta.
  // (La sesión SÍ participa en la validación de identidad: con "Para mí"
  // el documento escrito debe coincidir con el de la ficha vinculada —
  // ver sessionIdentityDoc en la sección de Validation.)

  // Cuentas de destino de pago configuradas por el organizador (Paso 3)
  const paymentAccounts = useMemo<PaymentAccount[]>(
    () => parsePaymentAccounts(event.paymentAccounts),
    [event.paymentAccounts]
  );

  // Fetch tasas BCV (USD y EUR) al montar — se obtienen UNA sola vez: el
  // monto y la tasa quedan congelados para toda la inscripción (Paso 3 los
  // muestra fijos). La tasa aplicada es la de la DIVISA de la pestaña elegida
  // (o la del evento si la pestaña hereda).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/bcv-rate", { cache: "no-store" });
        if (!res.ok) throw new Error("rate fetch failed");
        const data = await res.json();
        if (cancelled) return;
        const usd =
          typeof data?.rates?.USD === "number"
            ? data.rates.USD
            : typeof data?.rate === "number" && !isNaN(data.rate)
              ? data.rate
              : null;
        const eur =
          typeof data?.rates?.EUR === "number" ? data.rates.EUR : null;
        const cop =
          typeof data?.rates?.COP === "number" ? data.rates.COP : null;
        setBcvRates({ USD: usd, EUR: eur, COP: cop });
        setBcvSource(data.source || null);
      } catch {
        if (cancelled) return;
        setBcvRates({ USD: null, EUR: null, COP: null });
        setBcvSource("No disponible");
      } finally {
        if (!cancelled) setRateLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // ─── Handlers ──────────────────────────────────────────────

  const update = useCallback(
    <K extends keyof RegFormData>(field: K, value: RegFormData[K]) => {
      setFormData((d) => ({ ...d, [field]: value }));
      setErrors((e) => {
        if (!e[field]) return e;
        const next = { ...e };
        delete next[field];
        return next;
      });
    },
    []
  );

  const handleRegistrationTypeChange = (val: "self" | "other") => {
    // Reset perfil y estado de búsqueda al cambiar el tipo de inscripción,
    // CONSERVANDO la modalidad/distancia elegida (Carrera 10K, Caminata 5K,
    // 10K Silla de ruedas…): el participante cambia, la pestaña NO — si se
    // limpiara distanceId, la auto-selección devolvería al corredor a la
    // primera pestaña (Carrera 10K) y pisaría su elección.
    //
    // Además se cancela CUALQUIER búsqueda en vuelo (timer pendiente y
    // respuesta ya enviada): sin esto, la respuesta tardía del lookup de la
    // persona anterior rellenaba sus datos SOBRE el formulario ya limpio —
    // el bug de los datos del usuario logueado que reaparecían al marcar
    // «Para otra persona».
    if (lookupTimer.current) clearTimeout(lookupTimer.current);
    if (partnerLookupTimer.current) clearTimeout(partnerLookupTimer.current);
    lookupSeq.current += 1;
    partnerLookupSeq.current += 1;
    if (val === "self" && sessionRunner) {
      // Regreso a «Para mí»: recarga los datos del usuario logueado —
      // cédula, nombres, contacto y resto de la ficha de su sesión.
      setFormData((d) => ({
        ...EMPTY_FORM,
        registrationType: "self",
        distanceId: d.distanceId,
        cedula: sessionRunner.cedula || "",
        ...runnerLookupToForm(
          sessionRunner,
          clubesEvento,
          // Autollenado de talla solo con tallas habilitadas de ESTE evento
          shirtSizeValuesForEvent(event, !!event.includesJersey)
        ),
      }));
    } else {
      setFormData((d) => ({
        ...EMPTY_FORM,
        registrationType: val,
        distanceId: d.distanceId,
      }));
    }
    setErrors({});
    setLookupInfo(null);
    setDuplaMode(false);
    setPartnerLookupInfo(null);
    setDupCedula("idle");
    setDupPartner("idle");
    lastLookupCedula.current = "";
    lastPartnerLookupCedula.current = "";
  };

  /** ── Validación TEMPRANA de cédula duplicada ──
   *  Consulta al servidor si la cédula ya tiene inscripción en ESTE evento.
   *  Se dispara onBlur del campo y también dentro del debounce del lookup
   *  (600 ms tras dejar de escribir). fail-open: si la consulta falla NO
   *  bloquea — el check del servidor en /register sigue siendo la autoridad.
   */
  const verificarDuplicado = async (cedulaRaw: string, quien: "titular" | "partner") => {
    const setState = quien === "titular" ? setDupCedula : setDupPartner;
    const trimmed = cedulaRaw.trim();
    const digits = trimmed.replace(/\D/g, "");
    if (digits.length < 4) {
      setState("idle");
      return;
    }
    setState("checking");
    try {
      const res = await fetch(
        `/api/events/${encodeURIComponent(event.slug)}/check-cedula`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ cedula: trimmed }),
        }
      );
      const data = (await res.json().catch(() => null)) as
        | { exists?: boolean }
        | null;
      if (!res.ok || !data || typeof data.exists !== "boolean") {
        setState("error"); // fail-open: no bloquea el flujo
        return;
      }
      setState(data.exists ? "dup" : "idle");
    } catch {
      setState("error"); // fail-open: no bloquea el flujo
    }
  };

  /** Cédula: guarda el valor y busca el perfil guardado del atleta (debounce).
   *  En dupla: tampoco se permite repetir el documento del Integrante 2. */
  const handleCedulaChange = (value: string) => {
    update("cedula", value);
    // Al escribir cambia el documento: el veredicto anterior ya no aplica.
    setDupCedula("idle");
    if (lookupTimer.current) clearTimeout(lookupTimer.current);
    const trimmed = value.trim();
    const digits = trimmed.replace(/\D/g, "");
    if (digits.length < 4) {
      // Cédula borrada/incompleta: invalida cualquier búsqueda en vuelo para
      // que una respuesta tardía no rellene datos de la persona anterior.
      lookupSeq.current += 1;
      setLookupInfo(null);
      return;
    }
    // Misma cédula que el Integrante 2: bloquear de una vez
    if (
      duplaMode &&
      formData.partnerCedula.trim() &&
      trimmed.toUpperCase() === formData.partnerCedula.trim().toUpperCase()
    ) {
      setLookupInfo(null);
      setErrors((e) => ({
        ...e,
        cedula:
          "No puede ser el mismo documento del Integrante 2 — la dupla son 2 personas distintas",
      }));
      return;
    }
    lookupTimer.current = setTimeout(async () => {
      const key = trimmed.toUpperCase();
      // Validación temprana de duplicado: SIEMPRE que la cédula está completa,
      // ANTES del guard del lookup — re-escribir la misma cédula también
      // re-verifica (el estado se reinició al teclear).
      verificarDuplicado(trimmed, "titular");
      if (key === lastLookupCedula.current) return;
      lastLookupCedula.current = key;
      const seq = ++lookupSeq.current; // esta ronda solo es válida si sigue siendo la última
      try {
        const res = await fetch(
          `/api/runners/lookup?cedula=${encodeURIComponent(trimmed)}`
        );
        if (seq !== lookupSeq.current) return; // llegó tarde: ya cambió la modalidad/cédula
        if (!res.ok) return;
        const data = await res.json();
        if (data?.found && data.runner) {
          setFormData((d) => ({
            ...d,
            ...runnerLookupToForm(
              data.runner,
              clubesEvento,
              // Autollenado de talla solo con tallas habilitadas de ESTE evento
              shirtSizeValuesForEvent(event, !!event.includesJersey)
            ),
          }));
          setLookupInfo({
            nombre: `${data.runner.nombres} ${data.runner.apellidos}`.trim(),
          });
        } else {
          setLookupInfo(null);
          // «Para otra persona» + cédula SIN datos guardados: limpiar todos
          // los campos personales para llenarlos desde cero, conservando
          // SOLO el documento escrito (y su tipo) y la pestaña/categoría
          // elegida — nunca quedan restos de la persona anterior ni del
          // usuario logueado.
          setFormData((d) =>
            d.registrationType === "other"
              ? {
                  ...EMPTY_FORM,
                  registrationType: d.registrationType,
                  documentType: d.documentType,
                  cedula: d.cedula,
                  distanceId: d.distanceId,
                  categoryId: d.categoryId,
                }
              : d
          );
        }
      } catch {
        // La búsqueda es una mejora: si falla continúa el flujo manual
      }
    }, 600);
  };

  /** Cédula del INTEGRANTE 2 de la dupla: mismo mecanismo de lookup por cédula.
   *  Regla: NO se permite repetir el documento del Participante 1 — la dupla
   *  son 2 personas distintas. Error INMEDIATO al escribir, sin lookup ni
   *  autollenado (no aparece el aviso verde de "Encontrado"). */
  const handlePartnerCedulaChange = (value: string) => {
    update("partnerCedula", value);
    // Al escribir cambia el documento del integrante 2: reinicia el veredicto.
    setDupPartner("idle");
    if (partnerLookupTimer.current) clearTimeout(partnerLookupTimer.current);
    const trimmed = value.trim();
    const digits = trimmed.replace(/\D/g, "");
    if (digits.length < 4) {
      // Cédula borrada/incompleta: invalida cualquier búsqueda en vuelo.
      partnerLookupSeq.current += 1;
      setPartnerLookupInfo(null);
      return;
    }
    // Misma cédula que el Participante 1: bloquear de una vez
    if (
      formData.cedula.trim() &&
      trimmed.toUpperCase() === formData.cedula.trim().toUpperCase()
    ) {
      setPartnerLookupInfo(null);
      setErrors((e) => ({
        ...e,
        partnerCedula:
          "No puede ser el mismo documento del Participante 1 — la dupla son 2 personas distintas",
      }));
      return;
    }
    partnerLookupTimer.current = setTimeout(async () => {
      const key = trimmed.toUpperCase();
      // Validación temprana de duplicado del INTEGRANTE 2 (mismo criterio).
      verificarDuplicado(trimmed, "partner");
      if (key === lastPartnerLookupCedula.current) return;
      lastPartnerLookupCedula.current = key;
      const seq = ++partnerLookupSeq.current; // solo la última ronda escribe
      try {
        const res = await fetch(
          `/api/runners/lookup?cedula=${encodeURIComponent(trimmed)}`
        );
        if (seq !== partnerLookupSeq.current) return; // respuesta tardía de otra ronda
        if (!res.ok) return;
        const data = await res.json();
        if (data?.found && data.runner) {
          setFormData((d) => ({
            ...d,
            ...runnerLookupToPartnerForm(
              data.runner,
              // Autollenado de talla del integrante 2 con las tallas del evento
              shirtSizeValuesForEvent(event, !!event.includesJersey)
            ),
          }));
          setPartnerLookupInfo({
            nombre: `${data.runner.nombres} ${data.runner.apellidos}`.trim(),
          });
        } else {
          setPartnerLookupInfo(null);
        }
      } catch {
        // La búsqueda es una mejora: si falla continúa el flujo manual
      }
    }, 600);
  };

  /** Activa/desactiva la modalidad dupla (limpia el integrante 2 al salir) */
  const handleDuplaModeChange = (value: boolean) => {
    setDuplaMode(value);
    if (!value) {
      // Salida de dupla: cancela también la búsqueda del integrante 2 para
      // que su respuesta tardía no rellene campos ya limpiados.
      if (partnerLookupTimer.current) clearTimeout(partnerLookupTimer.current);
      partnerLookupSeq.current += 1;
      setFormData((d) => ({
        ...d,
        partnerCedula: "",
        partnerDocumentType: "CEDULA",
        partnerNombres: "",
        partnerApellidos: "",
        partnerFechaNacimiento: "",
        partnerGenero: "",
        partnerEmail: "",
        partnerTelefono: "",
        partnerShirtSize: "",
        partnerJerseySize: "",
      }));
      setPartnerLookupInfo(null);
      lastPartnerLookupCedula.current = "";
    } else {
      // La dupla compite por categoría compartida: fuera la casilla
      // Discapacidad (incompatible con el flujo de dupla)
      setFormData((d) => ({ ...d, discapacidad: false }));
    }
  };

  /**
   * Selector ÚNICO de modalidad (Paso 1): fusiona "¿Para quién es esta
   * inscripción?" y la antigua "Modalidad" en 3 opciones — Para mí
   * (Individual), Para otra persona (Individual) y Dupla / Pareja (2
   * integrantes).
   */
  const handleModalityChange = (val: "self" | "other" | "dupla") => {
    if (val === "dupla") {
      // De individual a dupla: conserva los datos del titular ya cargados,
      // limpia los del integrante 2 y desactiva la casilla Discapacidad.
      handleDuplaModeChange(true);
      return;
    }
    // A individual (para mí / para otra persona): reset completo del
    // formulario y dupla desactivada.
    handleRegistrationTypeChange(val);
  };

  // ─── Computed ──────────────────────────────────────────────

  const calculatedAge = useMemo(() => {
    if (!formData.fechaNacimiento) return null;
    const d = parseAnyDate(formData.fechaNacimiento);
    if (!d) return null;
    // Edad de COMPETENCIA bajo la regla del evento (ageCalcMode):
    //  - calendar_year (default): año del evento − año de nacimiento — la
    //    edad que el participante cumple durante el año de la carrera.
    //  - event_day: edad exacta cumplida al día del evento.
    // Es la edad que rige la asignación automática de categoría, el
    // bloqueo por edad mínima y la ficha final — la MISMA regla que
    // aplica el backend al registrar (calculateAge + event.ageCalcMode).
    return calculateAge(formData.fechaNacimiento, event.date, event.ageCalcMode);
  }, [formData.fechaNacimiento, event.date, event.ageCalcMode]);

  // ── Dupla: edad de competencia del integrante 2 (misma regla del evento) ──
  const partnerAge = useMemo(() => {
    if (!duplaMode || !formData.partnerFechaNacimiento) return null;
    const d = parseAnyDate(formData.partnerFechaNacimiento);
    if (!d) return null;
    return calculateAge(formData.partnerFechaNacimiento, event.date, event.ageCalcMode);
  }, [duplaMode, formData.partnerFechaNacimiento, event.date, event.ageCalcMode]);

  // (El diagnóstico EN VIVO de la fecha de nacimiento —birthDateIssue y
  // partnerBirthDateIssue— vive junto al rango dinámico del evento, más
  // abajo, porque depende de las categorías configuradas en el panel.)

  // ── Distancias (pestañas) del evento ──
  const eventDistances = useMemo(() => event.distances || [], [event.distances]);
  const selectedDistance = useMemo(
    () => eventDistances.find((d) => d.id === formData.distanceId) || null,
    [eventDistances, formData.distanceId]
  );

  /**
   * Pool de categorías EFECTIVO para la pestaña elegida: primero las
   * categorías de ESA distancia; si la pestaña no tiene (recreativa sin
   * categorías), las generales del evento; si tampoco hay, una categoría
   * sintética "General" con el precio de la distancia — el flujo nunca se
   * bloquea y el servidor resuelve categoryId real (o null) sin problema.
   *
   * DISCAPACIDAD (Task B): las categorías Discapacidad de la pestaña SOLO
   * entran en el pool cuando el corredor marcó la casilla; sin marcarla,
   * nadie cae en ellas por error. Con la casilla marcada el pool es SOLO
   * Discapacidad (una categoría para esa persona) y, si el organizador
   * eliminó la fila, una categoría sintética evita bloquear la inscripción
   * (el servidor la marca como Discapacidad sin categoría enlazada).
   */
  const baseCategoryPool = useMemo(() => {
    if (eventDistances.length === 0) {
      return poolForRunner(categories, formData.discapacidad);
    }
    if (!formData.distanceId) return [];
    const own = categories.filter(
      (c) => (c.distanceId || null) === formData.distanceId
    );
    let base = own;
    if (base.length === 0) {
      const general = categories.filter((c) => !c.distanceId);
      if (general.length > 0) base = general;
    }
    const d = eventDistances.find((x) => x.id === formData.distanceId);
    let pooled = poolForRunner(base, formData.discapacidad);
    if (pooled.length === 0 && base.length > 0 && !formData.discapacidad) {
      // Pestaña de modalidad especial (p. ej. 10K Silla de Ruedas) donde la
      // ÚNICA fila configurada está marcada Discapacidad y el corredor NO
      // marcó la casilla: la fila de SU pestaña ES su categoría (mismo
      // criterio que el asignador al aprobar) — nunca se cae a una categoría
      // sintética ni a las generales por-edad de otra modalidad.
      pooled = base;
    }
    if (pooled.length > 0) return pooled;
    if (formData.discapacidad) {
      // Pestaña con Discapacidad habilitada pero sin fila guardada:
      // categoría sintética (el servidor resuelve categoryId real o null)
      return [
        {
          ...defaultDiscapacidadRow(d?.price ?? event.price ?? 0),
          minAge: 0,
          maxAge: 999,
          id: `__disc_${formData.distanceId}__`,
          gender: "",
          price: d?.price ?? event.price ?? 0,
          distanceId: formData.distanceId,
          isDiscapacidad: true,
        },
      ];
    }
    return [
      {
        id: `__dist_${formData.distanceId}__`,
        name: d?.label || "General",
        gender: "",
        minAge: 0,
        maxAge: 999,
        price: d?.price ?? event.price ?? 0,
        distanceId: formData.distanceId,
      },
    ];
  }, [categories, eventDistances, formData.distanceId, formData.discapacidad, event.price]);

  // ── Modalidad Dupla: SOLO categorías de dupla/pareja del evento ──
  // El pool combina el NOMBRE ("Dupla", "Pareja") con la MODALIDAD marcada
  // en la tabla (DUPLA — incluye "Dupla (mixta o pareja)"): la categoría la
  // ELIGE el corredor del listado — nunca se ofrecen categorías individuales.
  // En modo INDIVIDUAL se excluyen las categorías marcadas DUPLA: la
  // modalidad de la fila decide la combinación según corresponda.
  const categoriesForDistance = useMemo(
    () =>
      duplaMode
        ? baseCategoryPool.filter(
            (c) => isDuplaCategoryName(c.name) || c.modality === "DUPLA"
          )
        : baseCategoryPool.filter((c) => c.modality !== "DUPLA"),
    [baseCategoryPool, duplaMode]
  );

  // ─── BLOQUEO POR EDAD DE COMPETENCIA (regla del evento) ───
  // Con la edad de competencia ya calculada bajo la regla del evento
  // (Año Calendario por defecto), la inscripción se BLOQUEA cuando el
  // participante no entra en NINGUNA categoría real de la modalidad
  // elegida — típicamente un menor de 15 años en una carrera cuya
  // categoría más joven empieza en 15 (normativa: no participan niños
  // menores de 15). Las filas sintéticas (pestañas sin categorías
  // configuradas) aceptan cualquier edad y NUNCA bloquean. En dupla la
  // categoría es compartida: debe existir UNA fila que acepte a AMBOS
  // integrantes. El mensaje distingue "no alcanza la edad mínima" del
  // rango general para que el corredor entienda el motivo exacto.
  const ageCategoryIssue = useMemo(() => {
    // Eventos con pestañas: sin modalidad elegida aún no se evalúa nada
    if (eventDistances.length > 0 && !formData.distanceId) return null;
    const pool = categoriesForDistance;
    if (pool.length === 0) return null;
    const fits = (c: RegCategory, age: number) =>
      age >= c.minAge &&
      (c.maxAge === 0 || c.maxAge >= 100 || age <= c.maxAge);
    if (duplaMode) {
      if (calculatedAge === null || partnerAge === null) return null;
      if (pool.some((c) => fits(c, calculatedAge) && fits(c, partnerAge)))
        return null;
      return `Ninguna categoría de dupla acepta las edades de competencia de los dos integrantes (${edadTexto(calculatedAge)} y ${edadTexto(partnerAge)}) bajo la regla de este evento. Verifica las fechas de nacimiento o contacta al organizador.`;
    }
    if (calculatedAge === null) return null;
    if (pool.some((c) => fits(c, calculatedAge))) return null;
    const minAge = Math.min(...pool.map((c) => c.minAge));
    const maxAge = Math.max(
      ...pool.map((c) => (c.maxAge === 0 || c.maxAge >= 100 ? 999 : c.maxAge))
    );
    // Por debajo del mínimo configurado (caso típico: menores de 15 en
    // carreras 15+) → mensaje de edad mínima; encima del rango → rango.
    if (calculatedAge < minAge) {
      return `La edad de competencia (${edadTexto(calculatedAge)}) no alcanza la edad mínima de esta modalidad (${edadTexto(minAge)}) bajo la regla del evento. Verifica la fecha de nacimiento o contacta al organizador.`;
    }
    return maxAge >= 999
      ? `La edad de competencia (${edadTexto(calculatedAge)}) no entra en ninguna categoría de esta modalidad — la categoría más joven pide mínimo ${edadTexto(minAge)}. Verifica la fecha de nacimiento o contacta al organizador.`
      : `La edad de competencia (${edadTexto(calculatedAge)}) no entra en ninguna categoría de esta modalidad (rango configurado: ${minAge}–${maxAge} años). Verifica la fecha de nacimiento o contacta al organizador.`;
  }, [
    categoriesForDistance,
    calculatedAge,
    partnerAge,
    duplaMode,
    eventDistances.length,
    formData.distanceId,
  ]);

  // ─── RANGO DE EDAD DINÁMICO — CATEGORÍAS DEL EVENTO EN EL PANEL ───
  // Fuente única de verdad: las filas de categoría que el organizador crea
  // en el administrador (minAge/maxAge por fila y pestaña). Carrera infantil
  // desde 4 o 6 años, carrera 15+, carrera solo para mayores — el formulario
  // se adapta SOLO, sin valores quemados en el código. Usa el MISMO pool
  // efectivo que el bloqueo por categoría (pestaña elegida → generales;
  // dupla/individual/discapacidad) y excluye filas sintéticas (__…) para no
  // inventar rangos de pestañas sin categorías.
  const rangoEdad = useMemo(() => {
    const reales = categoriesForDistance.filter(
      (c) => !String(c.id || "").startsWith("__")
    );
    return rangoEdadDesdeCategorias(reales);
  }, [categoriesForDistance]);

  // Límites del <input type="date"> de nacimiento derivados del MISMO rango:
  // el selector del navegador no ofrece fechas fuera de lo configurado en el
  // panel (una fecha escrita a mano sigue cayendo en la validación en vivo).
  // Año calendario: el más joven que cumple el piso nace el 31/12 de
  // (año del evento − piso); el más viejo del techo, el 01/01 de
  // (año del evento − techo). Event_day: fecha del evento − N años exactos.
  const limitesFechaNacimiento = useMemo((): { min?: string; max: string } => {
    const hoyISO = toInputDate(new Date());
    const fechaEvento = parseAnyDate(String(event.date));
    if (!fechaEvento || !rangoEdad.hasCats) return { max: hoyISO };
    const modoEventDay =
      (event.ageCalcMode || "calendar_year") === "event_day";
    let maxDate: Date;
    let minDate: Date | null = null;
    if (modoEventDay) {
      maxDate = new Date(fechaEvento);
      maxDate.setFullYear(maxDate.getFullYear() - rangoEdad.minAge);
      if (rangoEdad.maxAge < 999) {
        minDate = new Date(fechaEvento);
        minDate.setFullYear(minDate.getFullYear() - rangoEdad.maxAge);
      }
    } else {
      const anioEvento = fechaEvento.getFullYear();
      maxDate = new Date(anioEvento - rangoEdad.minAge, 11, 31);
      if (rangoEdad.maxAge < 999) {
        minDate = new Date(anioEvento - rangoEdad.maxAge, 0, 1);
      }
    }
    const maxISO = toInputDate(maxDate);
    return {
      min: minDate ? toInputDate(minDate) : undefined,
      max: maxISO > hoyISO ? hoyISO : maxISO,
    };
  }, [event.date, event.ageCalcMode, rangoEdad]);

  // Diagnóstico EN VIVO de la fecha de nacimiento (titular): se muestra al
  // instante bajo el campo, sin esperar al botón "Siguiente". El PISO de edad
  // ya NO es un valor quemado (antes «5 años»): lo impone ageCategoryIssue
  // con el rango configurado en el panel para ESTE evento (carrera infantil
  // 4+, 15+, etc.). Aquí queda solo el sanity de la fecha: inválida, futura
  // y el anti-error tipográfico >100 cuando el evento no cierra su techo por
  // debajo de 100 (si lo cierra, ageCategoryIssue bloquea con el rango exacto).
  const birthDateIssue = useMemo(() => {
    if (!formData.fechaNacimiento) return null;
    const d = parseAnyDate(formData.fechaNacimiento);
    if (!d) return "Fecha inválida — selecciona día, mes y año";
    const age = calcAge(d);
    if (age < 0) return "La fecha no puede ser futura — verifica el año";
    if (age > 100 && rangoEdad.maxAge >= 100)
      return "Verifica el año — la edad supera 100 años";
    return null;
  }, [formData.fechaNacimiento, rangoEdad.maxAge]);

  // Integrante 2 de la dupla: mismo sanity, mismo rango dinámico.
  const partnerBirthDateIssue = useMemo(() => {
    if (!duplaMode || !formData.partnerFechaNacimiento) return null;
    const d = parseAnyDate(formData.partnerFechaNacimiento);
    if (!d) return "Fecha inválida — selecciona día, mes y año";
    const age = calcAge(d);
    if (age < 0) return "La fecha no puede ser futura — verifica el año";
    if (age > 100 && rangoEdad.maxAge >= 100)
      return "Verifica el año — la edad supera 100 años";
    return null;
  }, [duplaMode, formData.partnerFechaNacimiento, rangoEdad.maxAge]);

  // Diagnóstico COMPLETO del campo fecha de nacimiento: sanity de la fecha
  // (inválida, futura, >100 solo con techo abierto) + bloqueo por edad de
  // competencia contra las categorías configuradas en el panel. Ambos
  // bloquean el avance del Paso 1 y el envío final.
  const fechaNacimientoIssue = birthDateIssue || ageCategoryIssue;
  // Dupla: el integrante 2 comparte el bloqueo conjunto por edades
  const partnerFechaNacimientoIssue =
    partnerBirthDateIssue || (duplaMode ? ageCategoryIssue : null);

  // ── ¿El evento tiene DUPAS reales para la pestaña elegida? ──
  // La tarjeta "Dupla / Pareja" del Paso 1 SOLO existe si el pool de la
  // distancia elegida (o las generales del evento, con el mismo fallback
  // que baseCategoryPool) contiene categorías de dupla — por NOMBRE
  // ("Dupla", "Pareja") o por la MODALIDAD DUPLA del generador. En eventos
  // 100% individuales la opción se oculta y el flujo nace —y queda— en una
  // opción individual válida ("Para mí"). Se ignora a propósito el filtro
  // Discapacidad: dupla y discapacidad son excluyentes y elegir Dupla
  // desmarca la casilla (comportamiento existente).
  const duplaAvailable = useMemo(() => {
    let base: RegCategory[] = [];
    if (eventDistances.length === 0) {
      base = categories;
    } else {
      if (!formData.distanceId) return false;
      base = categories.filter(
        (c) => (c.distanceId || null) === formData.distanceId
      );
      if (base.length === 0) {
        base = categories.filter((c) => !c.distanceId);
      }
    }
    if (base.length === 0) return false; // pool sintético: sin duplas
    return base.some(
      (c) => isDuplaCategoryName(c.name) || c.modality === "DUPLA"
    );
  }, [categories, eventDistances, formData.distanceId]);

  // SAFEGUARD: si la pestaña elegida NO tiene duplas (p. ej. el corredor
  // cambió de distancia después de activar la dupla), la modalidad vuelve
  // sola a la opción individual válida: se apaga el modo dupla (limpia el
  // integrante 2) y el RadioGroup cae en "Para mí" (registrationType nunca
  // cambió al entrar a dupla). Nunca queda "dupla" seleccionado sin
  // categorías de dupla que lo respalden.
  useEffect(() => {
    if (duplaMode && !duplaAvailable) {
      handleDuplaModeChange(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [duplaMode, duplaAvailable]);

  const selectedCategory = useMemo(() => {
    const pool = categoriesForDistance;
    return pool.find((c) => c.id === formData.categoryId) || null;
  }, [categoriesForDistance, formData.categoryId]);

  // ── Discapacidad: la casilla solo existe mientras la distancia elegida la
  // tenga habilitada. Si el corredor cambia a otra distancia, se limpia.
  const discapacidadAvailable = selectedDistance?.discapacidad === true;
  useEffect(() => {
    if (!discapacidadAvailable && formData.discapacidad) {
      update("discapacidad", false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [discapacidadAvailable]);

  // Auto-selección de distancia: la primera disponible (no agotada); si la
  // elegida se agota mientras llena el formulario, pasa a la siguiente libre.
  useEffect(() => {
    if (eventDistances.length === 0) {
      if (formData.distanceId) update("distanceId", "");
      return;
    }
    const current = eventDistances.find((d) => d.id === formData.distanceId);
    if (!current || current.soldOut) {
      const firstFree = eventDistances.find((d) => !d.soldOut);
      update("distanceId", firstFree ? firstFree.id : "");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventDistances, formData.distanceId]);

  // ── UNA SOLA PRENDA (Módulo 6 · Configuración del kit) ──
  // El Módulo 6 define UNA prenda por evento: maillot/jersey (Ajuste FIT)
  // cuando el evento lo marca, o franela — nunca ambos bloques a la vez.
  // La opción (Incluida sin declinar / Opcional con «No deseo $0») y el
  // precio por prenda se aplican a ESE único bloque, para el titular y el
  // integrante 2 de la dupla.
  const garmentIsMaillot = !!event.includesJersey;
  const showGarmentSection = garmentIsMaillot || !!event.hasShirt;
  // Opcional según el Módulo 6. Compatibilidad legacy: los eventos viejos
  // con maillot y "Sin Franela" (NONE) mantenían el maillot declinable a $0.
  const garmentOptional =
    event.hasShirtOption === "OPTIONAL" ||
    (garmentIsMaillot && event.hasShirtOption === "NONE");
  const garmentLabelText = garmentIsMaillot
    ? "Talla de maillot/jersey"
    : "Talla de franela";

  const shirtExtraUSD = useMemo(() => {
    if (!showGarmentSection) return 0;
    if (!formData.shirtSize) return 0;
    if (event.hasShirtOption === "OPTIONAL" && event.shirtPrice)
      return event.shirtPrice;
    return 0;
  }, [showGarmentSection, formData.shirtSize, event.hasShirtOption, event.shirtPrice]);

  const perPersonBase = selectedCategory?.price ?? event.price;
  const partnerShirtExtraUSD = useMemo(() => {
    if (!duplaMode || !showGarmentSection) return 0;
    if (!formData.partnerShirtSize) return 0;
    if (event.hasShirtOption === "OPTIONAL" && event.shirtPrice)
      return event.shirtPrice;
    return 0;
  }, [
    duplaMode,
    showGarmentSection,
    formData.partnerShirtSize,
    event.hasShirtOption,
    event.shirtPrice,
  ]);
  // COBRO DUPLA: precio POR PERSONA — 2 × base + extra de franela de cada uno
  const subtotalUSD = duplaMode ? perPersonBase * 2 : perPersonBase;
  const totalUSD =
    subtotalUSD + shirtExtraUSD + (duplaMode ? partnerShirtExtraUSD : 0);
  // ── Moneda efectiva (tasa BCV) ──
  // La pestaña elegida puede fijar su propia divisa ('' = hereda el evento).
  // USD, EUR y COP (Peso colombiano) son divisas válidas de un evento.
  const effectiveCurrency: "USD" | "EUR" | "COP" = (() => {
    const c = (selectedDistance?.currency || event.currency || "USD").toUpperCase();
    return c === "EUR" ? "EUR" : c === "COP" ? "COP" : "USD";
  })();
  const currencySymbol = effectiveCurrency === "EUR" ? "€" : "$";
  const bcvRate = bcvRates[effectiveCurrency]; // tasa de ESA divisa (null si no hay)
  const totalBs = bcvRate !== null ? totalUSD * bcvRate : null;

  const selectedPaymentMethod: MetodoPago | null =
    METODOS_PAGO.find((m) => m.id === formData.paymentMethod) || null;

  // Métodos y pasarelas habilitados PARA ESTE EVENTO (selección manual del
  // organizador en el panel). El corredor ve ÚNICAMENTE estos; un evento
  // sin selección explícita (legados, "") conserva el catálogo completo.
  const metodosDisponibles = useMemo<MetodoPago[]>(() => {
    const enabled = parsePaymentMethodsEnabled(event.paymentMethodsEnabled);
    if (enabled.length === 0) return METODOS_PAGO;
    return METODOS_PAGO.filter((m) => enabled.includes(m.id));
  }, [event.paymentMethodsEnabled]);

  // Preselección automática: si el evento deja habilitado UN ÚNICO método de
  // pago, va marcado de entrada — el corredor no tiene que «elegir» lo único
  // posible. Se re-aplica sola tras cualquier reinicio del formulario («Para
  // mí / Para otra persona», dupla → EMPTY_FORM) porque el efecto vigila
  // paymentMethod: al volver a "" se vuelve a marcar. Con 2+ métodos no se
  // marca ninguno: la elección sigue siendo del corredor.
  useEffect(() => {
    if (metodosDisponibles.length !== 1) return;
    const onlyId = metodosDisponibles[0].id;
    setFormData((d) =>
      d.paymentMethod === onlyId ? d : { ...d, paymentMethod: onlyId }
    );
  }, [metodosDisponibles, formData.paymentMethod]);

  // Cuentas que coinciden con el método seleccionado (o todas si aún no elige)
  const visibleAccounts = useMemo(() => {
    if (!selectedPaymentMethod) return paymentAccounts;
    const matches = paymentAccounts.filter(
      (a) => a.method === selectedPaymentMethod.id
    );
    return matches.length > 0 ? matches : paymentAccounts;
  }, [paymentAccounts, selectedPaymentMethod]);

  // Pre-compute suggested categories (age + gender match) DENTRO de la
  // pestaña de distancia elegida (el formulario aplica SOLO sus reglas).
  // DUPLA: la categoría es COMPARTIDA — solo cuentan las categorías
  // compatibles con AMBOS integrantes (edad de cada uno dentro del rango y
  // género mixto o igual para los dos).
  const eligibleCategories = useMemo(() => {
    const basePool = categoriesForDistance;
    if (calculatedAge === null) return basePool;
    const fits = (c: RegCategory, age: number, genero: string) => {
      const minOk = age >= c.minAge;
      const maxOk =
        c.maxAge === 0 || c.maxAge >= 100 || age <= c.maxAge;
      const genderOk =
        !c.gender ||
        c.gender === "Mixto" ||
        c.gender === "MIX" ||
        c.gender === "ALL" ||
        !genero ||
        c.gender === genero;
      return minOk && maxOk && genderOk;
    };
    if (duplaMode) {
      if (partnerAge === null) return [];
      return basePool.filter(
        (c) =>
          fits(c, calculatedAge, formData.genero) &&
          fits(c, partnerAge, formData.partnerGenero)
      );
    }
    return basePool.filter((c) => fits(c, calculatedAge, formData.genero));
  }, [
    categoriesForDistance,
    calculatedAge,
    formData.genero,
    formData.partnerGenero,
    duplaMode,
    partnerAge,
  ]);

  // ─── Categoría: asignación automática + ALTERNATIVAS ELEGIBLES ───────
  // Al cambiar la fecha de nacimiento o el género, el sistema recalcula y
  // reasigna la categoría que corresponde.
  // EXCEPCIÓN — Dupla: la categoría de dupla la ELIGE el corredor del
  // listado (Dupla Mixta, Dupla Familiar…), sin auto-asignación.
  // NUEVO — MTB/Ciclismo (La Ruta de la Campaña Admirable): el corredor
  // TAMBIÉN puede ELEGIR una de las categorías alternativas compatibles
  // («Otras categorías disponibles para ti»: Recreativo 25+, 100 kg,
  // E-bike solo masculino, Organismos de Seguridad). La elección manual
  // se RESPETA mientras siga vigente para su edad/género; si cambia la
  // edad o el sexo y la alternativa ya no aplica, vuelve sola a la
  // categoría por edad. El campo guardado sigue siendo categoryId: BD,
  // Turso y los reportes de cronometraje (ChuckScore / RACE RESULT 14)
  // no cambian.
  const esCiclismoMTB = esSportCiclismo(event.sportType);

  // Categoría por edad sugerida (mismo criterio histórico: género exacto
  // primero y rango de edad más estrecho que contenga la edad).
  const categoriaSugerida = useMemo<RegCategory | null>(() => {
    if (duplaMode) return null;
    if (eligibleCategories.length === 0) return null;
    const exactGender = eligibleCategories.filter(
      (c) => c.gender === formData.genero
    );
    const pool = exactGender.length > 0 ? exactGender : eligibleCategories;
    return (
      [...pool].sort(
        (a, b) => a.maxAge - a.minAge - (b.maxAge - b.minAge)
      )[0] || null
    );
  }, [duplaMode, eligibleCategories, formData.genero]);

  // Alternativas compatibles («Otras categorías disponibles para ti»):
  // filas especiales del pool de la pestaña (Recreativo / 100 kg / E-bike /
  // Organismos de Seguridad) que aplican a SU edad y género ahora mismo.
  // Solo en ciclismo, fuera de dupla y fuera del flujo Discapacidad.
  const alternativasCategoria = useMemo<RegCategory[]>(() => {
    if (!esCiclismoMTB || duplaMode || formData.discapacidad) return [];
    if (calculatedAge === null || !formData.genero) return [];
    return filtrarAlternativasMTB(
      categoriesForDistance,
      calculatedAge,
      formData.genero
    ).filter((c) => c.id !== categoriaSugerida?.id);
  }, [
    esCiclismoMTB,
    duplaMode,
    formData.discapacidad,
    calculatedAge,
    formData.genero,
    categoriesForDistance,
    categoriaSugerida,
  ]);

  // Selecciones VÁLIDAS ahora mismo: la sugerida por edad + las
  // alternativas vigentes. Un categoryId fuera de este set (edad/sexo que
  // cambió) se reasigna solo a la sugerida.
  const idsCategoriaValida = useMemo(() => {
    const ids = new Set<string>();
    if (categoriaSugerida) ids.add(categoriaSugerida.id);
    for (const a of alternativasCategoria) ids.add(a.id);
    return ids;
  }, [categoriaSugerida, alternativasCategoria]);

  // ¿La selección actual es una ALTERNATIVA elegida por el corredor
  // (no la categoría por edad)? Solo cambia la etiqueta del badge.
  const esEleccionManual = useMemo(
    () =>
      !duplaMode &&
      !!selectedCategory &&
      !!categoriaSugerida &&
      selectedCategory.id !== categoriaSugerida.id,
    [duplaMode, selectedCategory, categoriaSugerida]
  );

  useEffect(() => {
    if (duplaMode) return;
    if (!calculatedAge || !formData.genero) return;
    if (!categoriaSugerida) return;
    // Respeta la elección MANUAL (alternativa) mientras siga vigente.
    if (formData.categoryId && idsCategoriaValida.has(formData.categoryId)) {
      return;
    }
    if (categoriaSugerida.id !== formData.categoryId) {
      update("categoryId", categoriaSugerida.id);
    }
  }, [
    calculatedAge,
    formData.genero,
    formData.categoryId,
    categoriaSugerida,
    idsCategoriaValida,
    duplaMode,
    update,
  ]);

  // Dupla: si la categoría elegida deja de existir en el pool (cambio de
  // pestaña de distancia, o el organizador quitó la dupla), se limpia para
  // que el corredor elija otra del listado vigente.
  useEffect(() => {
    if (!duplaMode || !formData.categoryId) return;
    if (!categoriesForDistance.some((c) => c.id === formData.categoryId)) {
      update("categoryId", "");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [duplaMode, categoriesForDistance, formData.categoryId]);

  // ─── Resolución GARANTIZADA de categoría dentro de la pestaña ───
  // Tras la auto-asignación por edad puede quedar sin categoría cuando
  // NINGUNA fila de la pestaña encaja por edad/género. Con pestañas de
  // modalidad (Carrera 10K, Caminata 5K, 10K Silla de ruedas…) la categoría
  // NUNCA se deja vacía ni se fuerza a las categorías por-edad de otra
  // pestaña: se asigna la mejor fila de SU pestaña (género compatible
  // primero, luego la de rango más estrecho) — el lote Desde–Hasta de esa
  // fila es el que el asignador usará al aprobar. El modo clásico (sin
  // pestañas) conserva su comportamiento actual.
  // EXCEPCIÓN — EDAD DE COMPETENCIA: si la edad bajo la regla del evento
  // NO entra en NINGUNA fila de la pestaña, NO se fuerza categoría: manda
  // el bloqueo del Paso 1 (fechaNacimientoIssue) y el flujo no avanza —
  // nadie queda inscrito en una categoría que no le corresponde.
  useEffect(() => {
    if (duplaMode) return;
    if (eventDistances.length === 0 || !formData.distanceId) return;
    if (formData.categoryId) return;
    const pool = categoriesForDistance;
    if (pool.length === 0) return;
    const ageFits = (c: RegCategory, age: number) =>
      age >= c.minAge &&
      (c.maxAge === 0 || c.maxAge >= 100 || age <= c.maxAge);
    if (calculatedAge !== null && !pool.some((c) => ageFits(c, calculatedAge))) {
      return;
    }
    const compatible = pool.filter(
      (c) =>
        !c.gender ||
        c.gender === "Mixto" ||
        c.gender === "MIX" ||
        c.gender === "ALL" ||
        c.gender === formData.genero
    );
    const candidates = compatible.length > 0 ? compatible : pool;
    const best = [...candidates].sort(
      (a, b) => a.maxAge - a.minAge - (b.maxAge - b.minAge)
    )[0];
    if (best && best.id !== formData.categoryId) {
      update("categoryId", best.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    duplaMode,
    eventDistances.length,
    formData.distanceId,
    formData.categoryId,
    categoriesForDistance,
    calculatedAge,
    update,
  ]);

  const participantName = useMemo(() => {
    const n = formData.nombres.trim();
    const a = formData.apellidos.trim();
    if (!n && !a) return "";
    return `${n} ${a}`.trim();
  }, [formData.nombres, formData.apellidos]);

  // ── Validación de identidad: "Para mí" con sesión iniciada ──
  // Si el usuario tiene sesión y eligió "Para mí", el documento escrito debe
  // coincidir con el de la ficha vinculada a su cuenta. Si no coincide, está
  // inscribiendo a OTRA persona bajo su propia modalidad — se le bloquea el
  // avance (y el envío final) con un aviso claro: para un tercero existe la
  // opción "Para otra persona". En dupla no se exige (el integrante 1 puede
  // ser cualquier corredor) y con "Para otra persona" tampoco.
  const sessionIdentityDoc: string | null = useMemo(() => {
    if (!sessionRunner?.cedula) return null;
    if (duplaMode || formData.registrationType !== "self") return null;
    const typed = formData.cedula.trim();
    if (!typed) return null;
    if (isOwnSessionDoc(typed, sessionRunner.cedula)) return null;
    return sessionRunner.cedula.trim();
  }, [sessionRunner, duplaMode, formData.registrationType, formData.cedula]);

  // ─── Validation ────────────────────────────────────────────

  const validateStep = (step: number): boolean => {
    const newErrors: Partial<Record<keyof RegFormData | "waiverAccepted" | "reglamentoAccepted", string>> = {};
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const digitsOnly = (s: string) => s.replace(/\D/g, "");

    if (step === 1) {
      // Modalidad/DISTANCIA primero: obligatoria cuando el evento tiene pestañas
      if (eventDistances.length > 0 && !formData.distanceId) {
        newErrors.distanceId = eventDistances.every((d) => d.soldOut)
          ? "Todas las distancias están agotadas"
          : "Selecciona una modalidad/distancia";
      }
      // Datos del corredor: identidad + contacto + ubicación + emergencia
      if (!formData.cedula.trim()) newErrors.cedula = "Número de documento requerido";
      else if (formData.cedula.trim().length < 5) newErrors.cedula = "Mínimo 5 caracteres";
      // Validación temprana de duplicado: si el servidor ya confirmó que esta
      // cédula tiene inscripción en ESTE evento, el avance está BLOQUEADO —
      // el aviso llegó en el campo, no al final del formulario.
      if (
        !newErrors.cedula &&
        dupCedula === "dup"
      )
        newErrors.cedula =
          "Ya te encuentras inscrito en este evento con este número de documento. No puedes registrar una segunda inscripción.";
      // Identidad: "Para mí" con sesión exige el documento de la propia
      // sesión — no se puede avanzar con la cédula de otra persona.
      if (sessionIdentityDoc) {
        newErrors.cedula = identityMismatchMessage(sessionIdentityDoc);
      }
      if (!formData.nombres.trim()) newErrors.nombres = "Nombres requeridos";
      if (!formData.apellidos.trim()) newErrors.apellidos = "Apellidos requeridos";
      if (!formData.fechaNacimiento)
        newErrors.fechaNacimiento = "Fecha de nacimiento requerida";
      else if (fechaNacimientoIssue) newErrors.fechaNacimiento = fechaNacimientoIssue;
      if (!formData.genero) newErrors.genero = "Selecciona el género";
      if (!formData.email.trim()) newErrors.email = "Correo requerido";
      else if (!emailRegex.test(formData.email)) newErrors.email = "Correo inválido";
      if (!formData.telefono.trim()) newErrors.telefono = "Teléfono requerido";
      else if (
        digitsOnly(splitTelefono(formData.telefono, formData.phoneCode).numero)
          .length < 7
      )
        newErrors.telefono = "Mínimo 7 dígitos";
      if (!formData.pais) newErrors.pais = "Selecciona un país";
      if (!formData.estado) newErrors.estado = "Estado requerido";
      if (!formData.ciudad.trim()) newErrors.ciudad = "Ciudad requerida";
      if (!formData.emergName.trim()) newErrors.emergName = "Nombre del contacto requerido";
      if (!formData.emergPhone.trim()) newErrors.emergPhone = "Teléfono requerido";
      else if (digitsOnly(formData.emergPhone).length < 7)
        newErrors.emergPhone = "Mínimo 7 dígitos";
      if (!formData.emergRelation) newErrors.emergRelation = "Parentesco requerido";

      // ── Dupla: el integrante 2 pasa EXACTAMENTE las mismas reglas ──
      if (duplaMode) {
        if (!formData.partnerCedula.trim())
          newErrors.partnerCedula = "Número de documento requerido";
        else if (formData.partnerCedula.trim().length < 5)
          newErrors.partnerCedula = "Mínimo 5 caracteres";
        else if (
          formData.partnerCedula.trim().toUpperCase() ===
          formData.cedula.trim().toUpperCase()
        )
          newErrors.partnerCedula =
            "No puede ser el mismo documento del Participante 1 — la dupla son 2 personas distintas";
        // Validación temprana de duplicado del INTEGRANTE 2: mismo bloqueo.
        if (
          !newErrors.partnerCedula &&
          dupPartner === "dup"
        )
          newErrors.partnerCedula =
            "Ya se encuentra inscrito en este evento con este número de documento — no puede registrar una segunda inscripción.";
        if (!formData.partnerNombres.trim())
          newErrors.partnerNombres = "Nombres requeridos";
        if (!formData.partnerApellidos.trim())
          newErrors.partnerApellidos = "Apellidos requeridos";
        if (!formData.partnerFechaNacimiento)
          newErrors.partnerFechaNacimiento = "Fecha de nacimiento requerida";
        else if (partnerFechaNacimientoIssue)
          newErrors.partnerFechaNacimiento = partnerFechaNacimientoIssue;
        if (!formData.partnerGenero)
          newErrors.partnerGenero = "Selecciona el género";
        if (!formData.partnerEmail.trim())
          newErrors.partnerEmail = "Correo requerido";
        else if (!emailRegex.test(formData.partnerEmail))
          newErrors.partnerEmail = "Correo inválido";
        if (!formData.partnerTelefono.trim())
          newErrors.partnerTelefono = "Teléfono requerido";
        else if (digitsOnly(formData.partnerTelefono).length < 7)
          newErrors.partnerTelefono = "Mínimo 7 dígitos";
      }
    }

    if (step === 2) {
      // La distancia se valida en el Paso 1 (se elige PRIMERO)
      if (!formData.club) newErrors.club = "Selecciona una opción";
      if (
        formData.club === CLUB_OPCIONES_ESPECIALES[0] &&
        !formData.clubOtro.trim()
      )
        newErrors.clubOtro = "Especifica el nombre del club";
      if (!formData.categoryId)
        newErrors.categoryId = duplaMode
          ? "Selecciona la categoría de la dupla — solo se listan las categorías para 2 integrantes"
          : "No se pudo asignar una categoría automáticamente — verifica tu fecha de nacimiento y género";
      // Prenda del kit: con «No deseo ($0)» (opcional) es una respuesta
      // válida (sin talla = sin cargo). Incluida: talla obligatoria.
      if (showGarmentSection && !formData.shirtSize && !garmentOptional)
        newErrors.shirtSize = "Selecciona una talla";
    }

    if (step === 3) {
      if (!formData.paymentMethod) newErrors.paymentMethod = "Selecciona un método";
      if (
        selectedPaymentMethod?.requiereReferencia &&
        !formData.paymentRef.trim()
      )
        newErrors.paymentRef = "Número de referencia requerido";
      // Banco EMISOR: obligatorio para Pago Móvil (desde qué banco pagó)
      if (formData.paymentMethod === "movil" && !formData.paymentBank.trim())
        newErrors.paymentBank = "Selecciona el banco emisor del Pago Móvil";
      // Banco EMISOR de la TRANSFERENCIA NACIONAL (Bs): obligatorio — desde
      // qué banco realizó la transferencia el participante (conciliación).
      if (
        formData.paymentMethod === "transferencia" &&
        !formData.paymentBank.trim()
      )
        newErrors.paymentBank =
          "Selecciona el banco desde el que realizaste la transferencia";
      // Banco de ORIGEN: obligatorio para Zelle y Depósito en Divisas —
      // permite al organizador conciliar el pago aunque la referencia falle.
      if (
        (formData.paymentMethod === "zelle" ||
          formData.paymentMethod === "divisas") &&
        !formData.paymentBank.trim()
      )
        newErrors.paymentBank =
          formData.paymentMethod === "zelle"
            ? "Selecciona el banco emisor del Zelle — usa «Otro (especificar)» si no está en la lista"
            : "Selecciona o especifica el banco de origen del depósito en divisas";
      if (
        selectedPaymentMethod?.requiereComprobante &&
        !formData.paymentProof
      )
        newErrors.paymentProof = "Sube el comprobante de pago";
      if (!waiverAccepted) newErrors.waiverAccepted = "Debes aceptar la responsabilidad";
      if (!reglamentoAccepted)
        newErrors.reglamentoAccepted = "Debes aceptar el Reglamento General de Competencia";
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleNext = () => {
    if (validateStep(currentStep)) {
      if (currentStep < TOTAL_STEPS) {
        setCurrentStep((s) => s + 1);
        if (typeof window !== "undefined") {
          window.scrollTo({ top: 0, behavior: "smooth" });
        }
      }
    } else {
      toast({
        title: "Revisa los campos",
        description: "Algunos campos requeridos están incompletos o inválidos.",
        variant: "destructive",
      });
    }
  };

  const handlePrev = () => {
    if (currentStep > 1) {
      setCurrentStep((s) => s - 1);
      setErrors({});
      if (typeof window !== "undefined") {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    }
  };

  // ─── Submit ────────────────────────────────────────────────

  const handleSubmit = async () => {
    // ── Cédula duplicada: último control ANTES de finalizar ──
    // Si el check temprano confirmó duplicado (o el usuario regresó y cambió
    // cosas), no se envía nada: regreso al Paso 1 con la alerta visible.
    if (dupCedula === "dup" || dupPartner === "dup") {
      setErrors({
        ...(dupCedula === "dup"
          ? {
              cedula:
                "Ya te encuentras inscrito en este evento con este número de documento. No puedes registrar una segunda inscripción.",
            }
          : {}),
        ...(dupPartner === "dup"
          ? {
              partnerCedula:
                "Ya se encuentra inscrito en este evento con este número de documento — no puede registrar una segunda inscripción.",
            }
          : {}),
      });
      setCurrentStep(1);
      if (typeof window !== "undefined") {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
      toast({
        title: "Ya estás inscrito en este evento",
        description:
          "Con este número de documento ya existe una inscripción en este evento — no se permite una segunda.",
        variant: "destructive",
      });
      return;
    }
    // ── Identidad: último control ANTES de finalizar ──
    // Aunque el Paso 1 ya valida, el corredor pudo regresar y cambiar el
    // documento: si "Para mí" + sesión no coincide con su ficha, se cancela
    // el envío y se regresa al Paso 1 con el aviso claro.
    if (sessionIdentityDoc) {
      setErrors({ cedula: identityMismatchMessage(sessionIdentityDoc) });
      setCurrentStep(1);
      if (typeof window !== "undefined") {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
      toast({
        title: "El documento no coincide con tu sesión",
        description:
          "Con «Para mí» solo puedes inscribirte a ti mismo/a con los datos de tu cuenta. Para inscribir a otra persona elige «Para otra persona» (o esa persona crea su propia cuenta e inicia sesión).",
        variant: "destructive",
      });
      return;
    }
    if (!validateStep(3)) {
      // Sin la Liberación marcada → llevar al usuario DIRECTO al bloque:
      // desplazamiento suave hasta la casilla + foco en ella + aviso claro
      // (el bloque muestra además su banner rojo de error).
      if (!waiverAccepted && typeof document !== "undefined") {
        const block = document.getElementById("waiver-block");
        if (block) {
          block.scrollIntoView({ behavior: "smooth", block: "center" });
          const cb = document.getElementById("waiver") as HTMLElement | null;
          if (cb) {
            window.setTimeout(() => cb.focus({ preventScroll: true }), 350);
          }
        }
      }
      toast({
        title: "Datos incompletos",
        description: !waiverAccepted
          ? "Marca la casilla «Acepto la liberación de responsabilidad» para finalizar."
          : "Completa todos los campos requeridos del paso final.",
        variant: "destructive",
      });
      return;
    }

    // Verificación humana obligatoria: sin token (expiró, falló o aún no se
    // resolvió el reto) el envío no sale del navegador. Se lleva el foco al
    // bloque del captcha para que nadie se pierda el paso.
    if (TURNSTILE_ENABLED_CLIENT && !captchaToken.trim()) {
      toast({
        title: "Verificación humana pendiente",
        description:
          "Completa el captcha «No soy un robot» (justo encima de los botones) y vuelve a pulsar Finalizar Inscripción.",
        variant: "destructive",
      });
      if (typeof document !== "undefined") {
        const block = document.getElementById("turnstile-block");
        if (block) {
          block.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      }
      return;
    }

    setSubmitting(true);
    try {
      const dobDate = parseAnyDate(formData.fechaNacimiento);
      const dobStr = dobDate ? toDisplayDate(dobDate) : formData.fechaNacimiento;

      // Resolve final club/team name
      let finalTeam = formData.club;
      if (formData.club === CLUB_OPCIONES_ESPECIALES[0]) {
        finalTeam = formData.clubOtro.trim();
      } else if (formData.club === CLUB_OPCIONES_ESPECIALES[1]) {
        // «No encuentro mi club»: si el corredor escribió su club nuevo se
        // guarda ESE nombre; si lo dejó vacío, se conserva el literal de
        // siempre (el envío no se bloquea en ningún caso).
        finalTeam = formData.clubOtro.trim() || "No encontró su club";
      } else if (formData.club === CLUB_OPCIONES_ESPECIALES[2]) {
        finalTeam = "Independiente";
      }

      // ── Documento y teléfono FINALES que se guardan en BD ──
      // El documento canónico aplica la letra del tipo elegido cuando el
      // usuario escribió solo dígitos ("12345678" + V → "V12345678").
      // El teléfono se guarda COMPLETO con su prefijo internacional
      // ("+58 412-1234567") para WhatsApp y contacto internacional.
      const idNumberFinal = finalizeDocument(formData.documentType, formData.cedula);
      const partnerIdNumberFinal = finalizeDocument(
        formData.partnerDocumentType,
        formData.partnerCedula
      );
      const telParts = splitTelefono(formData.telefono, formData.phoneCode);
      const telefonoFinal = joinTelefono(telParts.codigo, telParts.numero);

      const payload = duplaMode
        ? {
            // ── DUPLA: dos integrantes, UN pago compartido, categoría única ──
            member: {
              firstName: formData.nombres.trim(),
              lastName: formData.apellidos.trim(),
              idNumber: idNumberFinal,
              documentType: formData.documentType,
              gender: formData.genero,
              dateOfBirth: dobStr,
              email: formData.email.trim(),
              phone: telefonoFinal,
              shirtSize: showGarmentSection ? formData.shirtSize : "",
              jerseySize: event.includesJersey ? formData.jerseySize : "",
            },
            partner: {
              firstName: formData.partnerNombres.trim(),
              lastName: formData.partnerApellidos.trim(),
              idNumber: partnerIdNumberFinal,
              documentType: formData.partnerDocumentType,
              gender: formData.partnerGenero,
              dateOfBirth: (() => {
                const d = parseAnyDate(formData.partnerFechaNacimiento);
                return d ? toDisplayDate(d) : formData.partnerFechaNacimiento;
              })(),
              email: formData.partnerEmail.trim(),
              phone: formData.partnerTelefono.trim(),
              shirtSize: showGarmentSection ? formData.partnerShirtSize : "",
              jerseySize: event.includesJersey ? formData.partnerJerseySize : "",
            },
            category: selectedCategory?.name || "",
            distanceId: formData.distanceId || undefined,
            team: finalTeam || "",
            estado: formData.estado,
            ciudad: formData.ciudad.trim(),
            pais: formData.pais || "Venezuela",
            emergencyContact: formData.emergName.trim(),
            emergencyPhone: formData.emergPhone.trim(),
            emergRelation: formData.emergRelation,
            paymentMethod: formData.paymentMethod,
            paymentRef: formData.paymentRef.trim(),
            paymentBank: formData.paymentBank.trim(),
            paymentProof: formData.paymentProof || "",
            waiverAccepted,
            reglamentoAccepted,
            captchaToken,
          }
        : {
            eventId: event.id,
            firstName: formData.nombres.trim(),
            lastName: formData.apellidos.trim(),
            email: formData.email.trim(),
            phone: telefonoFinal,
            idNumber: idNumberFinal,
            documentType: formData.documentType,
            gender: formData.genero,
            dateOfBirth: dobStr,
            shirtSize: showGarmentSection ? formData.shirtSize : "",
            jerseySize: event.includesJersey ? formData.jerseySize : "",
            category: selectedCategory?.name || "",
            // Fila REAL de categoría (no sintética): el servidor la enlaza por
            // ID directo — la pestaña elegida (Caminata, Silla de ruedas…)
            // define la categoría sin depender de coincidencias de nombre.
            categoryId:
              selectedCategory && !selectedCategory.id.startsWith("__")
                ? selectedCategory.id
                : undefined,
            // Persona con discapacidad (Task B): solo si la distancia la tiene habilitada
            discapacidad: formData.discapacidad && discapacidadAvailable,
            // Pestaña de distancia elegida (el servidor valida cupo y reglas)
            distanceId: formData.distanceId || undefined,
            team: finalTeam || "",
            emergencyContact: formData.emergName.trim(),
            emergencyPhone: formData.emergPhone.trim(),
            emergRelation: formData.emergRelation,
            estado: formData.estado,
            ciudad: formData.ciudad.trim(),
            pais: formData.pais || "Venezuela",
            paymentMethod: formData.paymentMethod,
            paymentRef: formData.paymentRef.trim(),
            paymentBank: formData.paymentBank.trim(),
            paymentProof: formData.paymentProof || "",
            waiverAccepted,
            reglamentoAccepted,
            captchaToken,
            totalAmount: totalUSD,
            bcvRate: bcvRate ?? undefined,
            totalBs: totalBs ?? undefined,
            // Divisa del monto (el servidor la recalcula con la tasa guardada)
            currency: effectiveCurrency,
            registrationType: formData.registrationType,
          };

      const endpoint = duplaMode ? "register-dupla" : "register";
      const res = await fetch(
        `/api/events/${encodeURIComponent(event.slug)}/${endpoint}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );

      const result = await res.json().catch(() => ({}));
      if (!res.ok) {
        // El token pudo consumirse al validar (tokens de un solo uso): el
        // widget se reinicia para que el próximo intento traiga uno fresco.
        captchaRef.current?.reset();
        toast({
          title: "Error de inscripción",
          description:
            (result && typeof result === "object" && "error" in result && String((result as Record<string, unknown>).error)) ||
            "No se pudo procesar la inscripción.",
          variant: "destructive",
        });
        return;
      }

      const regObj = result as Record<string, unknown>;
      const combinedObj = duplaMode
        ? ((regObj?.combined ?? {}) as Record<string, unknown>)
        : null;
      const regId =
        (regObj && (
          (duplaMode
            ? ((regObj.primary as Record<string, unknown>)?.id as string)
            : ((regObj.id as string) || (regObj.registrationId as string)))
        )) || undefined;

      // Preferimos los montos CONGELADOS POR EL SERVIDOR (tasa BCV guardada
      // en BD al momento de inscribirse); si no vienen, los del cliente.
      // En dupla el servidor devuelve el total COMBINADO del par en `combined`.
      const serverTotal = typeof (
        duplaMode ? combinedObj?.totalAmount : regObj?.totalAmount
      ) === "number"
        ? ((duplaMode ? combinedObj?.totalAmount : regObj?.totalAmount) as number)
        : null;
      const serverBs = typeof (
        duplaMode ? combinedObj?.totalAmountBs : regObj?.totalAmountBs
      ) === "number"
        ? ((duplaMode ? combinedObj?.totalAmountBs : regObj?.totalAmountBs) as number)
        : null;
      const serverRate = typeof (
        duplaMode ? combinedObj?.bcvRate : regObj?.bcvRate
      ) === "number"
        ? ((duplaMode ? combinedObj?.bcvRate : regObj?.bcvRate) as number)
        : null;
      const serverCurrency = String(
        (duplaMode ? combinedObj?.currency : regObj?.currency) || ""
      ).toUpperCase();
      const partnerDobDisplay = duplaMode
        ? (() => {
            const d = parseAnyDate(formData.partnerFechaNacimiento);
            return d ? toDisplayDate(d) : formData.partnerFechaNacimiento;
          })()
        : "";
      // Momento EXACTO de la aceptación: el createdAt que asignó el SERVIDOR
      // al crear la fila (UTC → hora local del atleta al mostrarlo). Fallback:
      // reloj del navegador si la respuesta no trajera la fecha.
      const aceptadoEnIso =
        String(
          (duplaMode
            ? ((regObj.primary as Record<string, unknown>)?.createdAt as string | undefined)
            : (regObj?.createdAt as string | undefined)) || ""
        ) || new Date().toISOString();
      setSuccessData({
        registrationId: regId ? String(regId) : undefined,
        categoryName: selectedCategory?.name || "",
        distanceLabel: selectedDistance?.label || "",
        categoryPrice: selectedCategory?.price ?? event.price,
        shirtSize: showGarmentSection ? formData.shirtSize : "",
        jerseySize: event.includesJersey ? formData.jerseySize : "",
        shirtExtraUSD,
        totalUSD: serverTotal != null ? serverTotal : totalUSD,
        totalBs: serverBs != null ? serverBs : totalBs,
        bcvRate: serverRate != null ? serverRate : bcvRate,
        currency:
          serverCurrency === "EUR" ||
          serverCurrency === "USD" ||
          serverCurrency === "COP"
            ? serverCurrency
            : effectiveCurrency,
        paymentMethodLabel: selectedPaymentMethod?.label || formData.paymentMethod,
        paymentRef: formData.paymentRef.trim(),
        // Banco emisor/de origen (Pago Móvil, Transferencia Nacional, Zelle
        // y Divisas) — sale en el comprobante de éxito
        paymentBank: [
          "movil",
          "transferencia",
          "zelle",
          "divisas",
        ].includes(formData.paymentMethod)
          ? formData.paymentBank.trim()
          : "",
        email: formData.email.trim(),
        telefono: telefonoFinal,
        fechaNacimiento: dobStr,
        edad: calculatedAge,
        genero: formData.genero,
        discapacidad: formData.discapacidad && discapacidadAvailable,
        estado: formData.estado,
        ciudad: formData.ciudad.trim(),
        club: finalTeam || "",
        emergName: formData.emergName.trim(),
        emergPhone: formData.emergPhone.trim(),
        emergRelation: formData.emergRelation,
        isDupla: duplaMode,
        partnerName: duplaMode
          ? `${formData.partnerNombres.trim()} ${formData.partnerApellidos.trim()}`.trim()
          : "",
        partnerCedula: duplaMode ? formData.partnerCedula.trim() : "",
        partnerFechaNacimiento: partnerDobDisplay,
        partnerEdad: duplaMode ? partnerAge : null,
        partnerShirtSize:
          duplaMode && showGarmentSection ? formData.partnerShirtSize : "",
        // Declaración legal del recibo: documento canónico del titular y
        // fecha/hora exacta de la aceptación (createdAt del servidor).
        cedulaTitular: idNumberFinal,
        aceptadoEnIso,
      });

      toast({
        title: duplaMode ? "¡Dupla inscrita!" : "¡Inscripción enviada!",
        description: duplaMode
          ? "Los 2 integrantes quedaron en preinscripción, pendientes de aprobación."
          : "Tu solicitud está pendiente de aprobación.",
      });
    } catch {
      toast({
        title: "Error de conexión",
        description: "No se pudo enviar la inscripción. Intenta de nuevo.",
        variant: "destructive",
      });
    } finally {
      setSubmitting(false);
    }
  };

  // ─── Success screen ────────────────────────────────────────

  if (successData) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-red-50 via-white to-amber-50 px-4 py-10">
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="mx-auto max-w-xl"
        >
          <Card className="border-red-200 p-0 shadow-xl">
            <div className="gradient-primary rounded-t-xl px-6 py-8 text-center text-white">
              <motion.div
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                transition={{ delay: 0.15, type: "spring" }}
                className="mx-auto flex size-20 items-center justify-center rounded-full bg-white/20 backdrop-blur"
              >
                <PartyPopper className="size-10" />
              </motion.div>
              <h2 className="mt-4 text-2xl font-bold">
                {successData.isDupla ? "¡Dupla Registrada!" : "¡Inscripción Registrada!"}
              </h2>
              <p className="mt-1 text-sm text-white/90">
                {successData.isDupla
                  ? "Los 2 integrantes quedaron en preinscripción, pendiente de aprobación"
                  : "Tu solicitud está pendiente de aprobación"}
              </p>
            </div>

            <div className="space-y-4 px-6 py-6">
              {/* ── Datos del evento ── */}
              <div className="rounded-xl bg-gray-50 p-5">
                <p className="mb-3 text-[11px] font-semibold uppercase tracking-wide text-red-600">
                  Datos del evento
                </p>
                <div className="space-y-2.5">
                  <div className="flex justify-between gap-3 text-sm">
                    <span className="shrink-0 text-gray-500">Evento</span>
                    <span className="text-right font-semibold text-gray-900">
                      {event.title}
                    </span>
                  </div>
                  <div className="flex justify-between gap-3 text-sm">
                    <span className="shrink-0 text-gray-500">Fecha</span>
                    <span className="text-right font-semibold text-gray-900">
                      {event.date ? formatEventDateLong(event.date) : "Por confirmar"}
                    </span>
                  </div>
                  <div className="flex justify-between gap-3 text-sm">
                    <span className="shrink-0 text-gray-500">Lugar</span>
                    <span className="text-right font-semibold text-gray-900">
                      {event.location || "Por confirmar"}
                    </span>
                  </div>
                </div>
              </div>

              {/* ── Datos del participante ── */}
              <div className="rounded-xl bg-gray-50 p-5">
                <p className="mb-3 text-[11px] font-semibold uppercase tracking-wide text-red-600">
                  Datos del participante
                </p>
                <div className="space-y-2.5">
                  <div className="flex justify-between gap-3 text-sm">
                    <span className="shrink-0 text-gray-500">Nombre</span>
                    <span className="text-right font-semibold text-gray-900">
                      {participantName || "—"}
                    </span>
                  </div>
                  <div className="flex justify-between gap-3 text-sm">
                    <span className="shrink-0 text-gray-500">Cédula</span>
                    <span className="font-semibold text-gray-900">
                      {formData.cedula}
                    </span>
                  </div>
                  <div className="flex justify-between gap-3 text-sm">
                    <span className="shrink-0 text-gray-500">F. de nacimiento</span>
                    <span className="font-semibold text-gray-900">
                      {successData.fechaNacimiento}
                      {successData.edad !== null
                        ? ` (${edadTexto(successData.edad)})`
                        : ""}
                    </span>
                  </div>
                  <div className="flex justify-between gap-3 text-sm">
                    <span className="shrink-0 text-gray-500">Género</span>
                    <span className="font-semibold text-gray-900">
                      {successData.genero === "F"
                        ? "Femenino"
                        : successData.genero === "M"
                        ? "Masculino"
                        : "—"}
                    </span>
                  </div>
                  <div className="flex justify-between gap-3 text-sm">
                    <span className="shrink-0 text-gray-500">Correo</span>
                    <span className="text-right font-semibold break-all text-gray-900">
                      {successData.email || "—"}
                    </span>
                  </div>
                  <div className="flex justify-between gap-3 text-sm">
                    <span className="shrink-0 text-gray-500">Teléfono</span>
                    <span className="font-semibold text-gray-900">
                      {successData.telefono || "—"}
                    </span>
                  </div>
                  <div className="flex justify-between gap-3 text-sm">
                    <span className="shrink-0 text-gray-500">Lugar de residencia</span>
                    <span className="text-right font-semibold text-gray-900">
                      {[successData.ciudad, successData.estado]
                        .filter(Boolean)
                        .join(", ") || "—"}
                    </span>
                  </div>
                  <div className="flex justify-between gap-3 text-sm">
                    <span className="shrink-0 text-gray-500">Club / Team</span>
                    <span className="text-right font-semibold text-gray-900">
                      {successData.club || "Independiente"}
                    </span>
                  </div>
                  <div className="flex justify-between gap-3 text-sm">
                    <span className="shrink-0 text-gray-500">Contacto de emergencia</span>
                    <span className="text-right font-semibold text-gray-900">
                      {successData.emergName
                        ? `${successData.emergName} (${successData.emergPhone})${
                            successData.emergRelation
                              ? ` — ${successData.emergRelation}`
                              : ""
                          }`
                        : "—"}
                    </span>
                  </div>
                </div>
              </div>

              {/* ── Integrante 2 de la dupla ── */}
              {successData.isDupla && (
                <div className="rounded-xl bg-gray-50 p-5">
                  <p className="mb-3 text-[11px] font-semibold uppercase tracking-wide text-red-600">
                    Integrante 2 · compañero/a de dupla
                  </p>
                  <div className="space-y-2.5">
                    <div className="flex justify-between gap-3 text-sm">
                      <span className="shrink-0 text-gray-500">Nombre</span>
                      <span className="text-right font-semibold text-gray-900">
                        {successData.partnerName || "—"}
                      </span>
                    </div>
                    <div className="flex justify-between gap-3 text-sm">
                      <span className="shrink-0 text-gray-500">Cédula</span>
                      <span className="font-semibold text-gray-900">
                        {successData.partnerCedula || "—"}
                      </span>
                    </div>
                    <div className="flex justify-between gap-3 text-sm">
                      <span className="shrink-0 text-gray-500">F. de nacimiento</span>
                      <span className="font-semibold text-gray-900">
                        {successData.partnerFechaNacimiento || "—"}
                        {successData.partnerEdad !== null
                          ? ` (${edadTexto(successData.partnerEdad)})`
                          : ""}
                      </span>
                    </div>
                    {successData.partnerShirtSize && (
                      <div className="flex justify-between gap-3 text-sm">
                        <span className="shrink-0 text-gray-500">{garmentLabelText}</span>
                        <Badge variant="secondary" className="text-xs">
                          <Shirt className="mr-1 size-3" /> {successData.partnerShirtSize}
                        </Badge>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* ── Inscripción ── */}
              <div className="rounded-xl bg-gray-50 p-5">
                <p className="mb-3 text-[11px] font-semibold uppercase tracking-wide text-red-600">
                  Detalle de la inscripción
                </p>
                <div className="space-y-2.5">
                  {successData.distanceLabel && (
                    <div className="flex items-center justify-between gap-3 text-sm">
                      <span className="shrink-0 text-gray-500">Distancia</span>
                      <Badge className="bg-red-600 text-white hover:bg-red-600">
                        {successData.distanceLabel}
                      </Badge>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span className="shrink-0 text-gray-500">Categoría</span>
                    <span className="flex items-center gap-1.5">
                      {successData.discapacidad && (
                        <Badge className="bg-purple-600 text-[10px] text-white hover:bg-purple-600">
                          <Accessibility className="mr-1 size-3" /> Discapacidad
                        </Badge>
                      )}
                      <Badge className="bg-red-50 text-red-700 hover:bg-red-50">
                        {successData.categoryName || "—"}
                      </Badge>
                    </span>
                  </div>
                  {successData.shirtSize && (
                    <div className="flex items-center justify-between gap-3 text-sm">
                      <span className="shrink-0 text-gray-500">{garmentLabelText}</span>
                      <Badge variant="secondary" className="text-xs">
                        <Shirt className="mr-1 size-3" /> {successData.shirtSize}
                        {event.hasShirtOption === "OPTIONAL" &&
                        successData.shirtExtraUSD > 0
                          ? ` (+${successData.currency === "EUR" ? "€" : "$"}${successData.shirtExtraUSD.toFixed(2)})`
                          : event.hasShirtOption === "INCLUDED"
                          ? " (incluida)"
                          : ""}
                      </Badge>
                    </div>
                  )}
                  {successData.jerseySize && (
                    <div className="flex items-center justify-between gap-3 text-sm">
                      <span className="shrink-0 text-gray-500">Talla de maillot/jersey</span>
                      <Badge variant="secondary" className="text-xs">
                        <Shirt className="mr-1 size-3" /> {successData.jerseySize} (Ajuste FIT)
                      </Badge>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-3 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2.5 text-sm">
                    <span className="flex items-center gap-1.5 text-blue-800">
                      <KeyRound className="size-4 shrink-0" />
                      {successData.isDupla ? "Dorsales (1 por integrante) y caja de retiro" : "Dorsal y caja de retiro"}
                    </span>
                    <span className="text-right text-xs font-medium leading-snug text-blue-700">
                      {successData.isDupla
                        ? "Cada integrante recibe su propio dorsal al aprobar el pago"
                        : "Se asignan automáticamente al aprobar tu pago"}
                    </span>
                  </div>
                </div>
              </div>

              {/* ── Pago ── */}
              <div className="rounded-xl bg-gray-50 p-5">
                <p className="mb-3 text-[11px] font-semibold uppercase tracking-wide text-red-600">
                  Resumen de pago
                </p>
                <div className="space-y-2.5">
                  <div className="flex justify-between gap-3 text-sm">
                    <span className="shrink-0 text-gray-500">
                      Inscripción ({successData.distanceLabel ? `${successData.distanceLabel} · ` : ""}
                      {successData.categoryName || "categoría"})
                      {successData.isDupla ? " · 2 integrantes" : ""}
                    </span>
                    <span className="font-semibold text-gray-900">
                      {successData.currency === "EUR" ? "€" : "$"}
                      {successData.categoryPrice.toFixed(2)}
                      {successData.isDupla ? " × 2" : ""}
                    </span>
                  </div>
                  {successData.shirtSize && successData.shirtExtraUSD > 0 && (
                    <div className="flex justify-between gap-3 text-sm">
                      <span className="shrink-0 text-gray-500">
                        {garmentIsMaillot ? "Maillot/Jersey" : "Franela"} ({successData.shirtSize})
                      </span>
                      <span className="font-semibold text-gray-900">
                        {successData.currency === "EUR" ? "€" : "$"}
                        {successData.shirtExtraUSD.toFixed(2)}
                      </span>
                    </div>
                  )}
                  <Separator className="bg-gray-200" />
                  <div className="flex justify-between text-sm">
                    <span className="font-semibold text-gray-700">
                      Total {String(successData.currency || "").toUpperCase() === "EUR" ? "EUR" : String(successData.currency || "").toUpperCase() === "COP" ? "COP" : "USD"}
                    </span>
                    <span className="font-bold text-red-600">
                      {successData.currency === "EUR" ? "€" : "$"}
                      {successData.totalUSD.toFixed(2)}
                    </span>
                  </div>
                  {successData.totalBs !== null && (
                    <div className="flex justify-between text-sm">
                      <span className="font-semibold text-gray-700">Total Bs</span>
                      <span className="font-bold text-gray-900">
                        Bs.{" "}
                        {successData.totalBs.toLocaleString("es-VE", {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}
                      </span>
                    </div>
                  )}
                  {successData.bcvRate !== null && (
                    <div className="flex justify-between text-xs">
                      <span className="text-gray-400">Tasa BCV aplicada</span>
                      <span className="text-gray-500">
                        Bs. {successData.bcvRate.toLocaleString("es-VE", { maximumFractionDigits: 2 })} /{" "}
                        {String(successData.currency || "").toUpperCase() === "EUR"
                          ? "EUR"
                          : String(successData.currency || "").toUpperCase() === "COP"
                            ? "COP"
                            : "USD"}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between gap-3 text-sm">
                    <span className="shrink-0 text-gray-500">Método de pago</span>
                    <span className="font-semibold text-gray-900">
                      {successData.paymentMethodLabel || "—"}
                    </span>
                  </div>
                  {successData.paymentRef && (
                    <div className="flex justify-between gap-3 text-sm">
                      <span className="shrink-0 text-gray-500">Referencia</span>
                      <span className="font-semibold text-gray-900">
                        {successData.paymentRef}
                      </span>
                    </div>
                  )}
                  {successData.paymentBank && (
                    <div className="flex justify-between gap-3 text-sm">
                      <span className="shrink-0 text-gray-500">Banco emisor</span>
                      <span className="font-semibold text-gray-900">
                        {successData.paymentBank}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between items-center text-sm">
                    <span className="text-gray-500">Estado</span>
                    <Badge className="bg-amber-100 text-amber-700 hover:bg-amber-100">
                      PREINSCRITO · PENDIENTE
                    </Badge>
                  </div>
                  {successData.registrationId && (
                    <div className="flex justify-between gap-3 text-xs">
                      <span className="text-gray-400">ID de inscripción</span>
                      <span className="font-mono text-gray-600">
                        {successData.registrationId}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* ── DECLARACIÓN DE ACEPTACIÓN — respaldo legal del registro ── */}
              <div className="rounded-xl border-2 border-gray-300 bg-white px-5 py-4">
                <div className="mb-2.5 flex items-center gap-2.5">
                  <div className="flex size-9 items-center justify-center rounded-lg bg-gray-900 text-white">
                    <ShieldCheck className="size-4" />
                  </div>
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wide text-gray-900">
                      Declaración de aceptación
                    </p>
                    <p className="text-[10px] text-gray-500">
                      Respaldo legal del registro — conserva este comprobante
                    </p>
                  </div>
                </div>
                <p className="text-xs leading-relaxed text-gray-700">
                  <span className="font-bold text-gray-900">
                    DECLARACIÓN DE ACEPTACIÓN:
                  </span>{" "}
                  El participante acepta las condiciones del evento y la
                  liberación de responsabilidad (Exoneración de
                  Responsabilidad) declarada al momento del registro.
                </p>
                <div className="mt-3 space-y-1.5 border-t border-dashed border-gray-300 pt-3 text-xs">
                  <div className="flex justify-between gap-3">
                    <span className="shrink-0 text-gray-500">
                      Documento del titular
                    </span>
                    <span className="text-right font-semibold text-gray-900">
                      {successData.cedulaTitular || "—"}
                    </span>
                  </div>
                  {successData.isDupla && successData.partnerCedula && (
                    <div className="flex justify-between gap-3">
                      <span className="shrink-0 text-gray-500">
                        Documento integrante 2
                      </span>
                      <span className="text-right font-semibold text-gray-900">
                        {successData.partnerCedula}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between gap-3">
                    <span className="shrink-0 text-gray-500">
                      Fecha y hora de la aceptación
                    </span>
                    <span className="text-right font-semibold text-gray-900">
                      {formatoFechaHoraAceptacion(successData.aceptadoEnIso)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Aviso de política: NO REEMBOLSABLE */}
              <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3">
                <p className="text-xs font-semibold text-red-800">
                  Las inscripciones NO son reembolsables bajo ninguna
                  circunstancia — el pago realizado es definitivo.
                </p>
              </div>

              <p className="text-center text-sm text-gray-500">
                {successData.isDupla
                  ? "Recibirán la confirmación por correo electrónico (ambos integrantes) una vez verificado el pago — lapso de 24 a 48 horas."
                  : "Recibirás confirmación por correo electrónico una vez aprobada tu inscripción. En un lapso de 24 a 48 horas llega la verificación de tu pago."}
              </p>

              <div className="flex flex-col gap-3 sm:flex-row sm:justify-center">
                <Button
                  variant="outline"
                  className="w-full gap-2 sm:w-auto"
                  onClick={() => window.print()}
                >
                  <Printer className="size-4" /> Imprimir comprobante
                </Button>
                <Link href={`/eventos/${event.slug}`}>
                  <Button variant="outline" className="w-full gap-2 sm:w-auto">
                    <ArrowLeft className="size-4" /> Volver al evento
                  </Button>
                </Link>
                <Link href="/#eventos">
                  <Button className="gradient-primary w-full gap-2 text-white sm:w-auto">
                    <Trophy className="size-4" /> Ver otros eventos
                  </Button>
                </Link>
              </div>
            </div>
          </Card>
        </motion.div>
      </div>
    );
  }

  // ─── Main render ───────────────────────────────────────────

  return (
    <div className="min-h-screen bg-gray-50 vbr-wizard">
      {/* Header */}
      <header className="gradient-primary text-white">
        <div className="mx-auto max-w-[1600px] px-4 py-5 sm:px-6 lg:px-8">
          <Link
            href={`/eventos/${event.slug}`}
            className="mb-3 inline-flex items-center gap-1 text-sm text-white/80 transition-colors hover:text-white"
          >
            <ChevronLeft className="size-4" /> Volver al evento
          </Link>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="text-xl font-bold sm:text-2xl">{event.title}</h1>
              <p className="mt-1 text-sm text-white/85">
                Formulario de inscripción
              </p>
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-white/90 sm:text-sm">
              <span className="flex items-center gap-1.5">
                <Calendar className="size-4" />
                {event.date ? formatEventDateLong(event.date) : "Por confirmar"}
              </span>
              <span className="flex items-center gap-1.5">
                <MapPin className="size-4" />
                {event.location || "Por confirmar"}
              </span>
            </div>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-[1600px] px-4 py-6 sm:px-6 lg:px-8">
        {/* Step indicator */}
        <StepIndicator currentStep={currentStep} />

        {/* Two-column layout */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <main className="lg:col-span-2">
            <Card className="p-0">
              {/* Card header */}
              <div className="flex items-center gap-3 border-b border-gray-100 px-6 py-4">
                <div className="flex size-10 items-center justify-center rounded-lg bg-red-50 text-red-600">
                  {(() => {
                    const Icon = STEPS[currentStep - 1].icon;
                    return <Icon className="size-5" />;
                  })()}
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-red-600">
                    Paso {currentStep} de {TOTAL_STEPS}
                  </p>
                  <h2 className="text-lg font-bold text-gray-900">
                    {STEPS[currentStep - 1].label}
                  </h2>
                </div>
              </div>

              {/* Card body */}
              <div className="px-6 py-6">
                <AnimatePresence mode="wait">
                  <motion.div
                    key={currentStep}
                    initial={{ opacity: 0, x: 20 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -20 }}
                    transition={{ duration: 0.25 }}
                  >
                    {currentStep === 1 &&
                      renderStep1({
                        formData,
                        lookupInfo,
                        calculatedAge,
                        birthDateIssue,
                        fechaNacimientoIssue,
                        limitesFechaNacimiento,
                        errors,
                        update,
                        handleCedulaChange,
                        event,
                        bcvRates,
                        onModalityChange: handleModalityChange,
                        duplaMode,
                        duplaAvailable,
                        partnerAge,
                        partnerBirthDateIssue,
                        partnerFechaNacimientoIssue,
                        partnerLookupInfo,
                        handlePartnerCedulaChange,
                        sessionIdentityDoc,
                        dupCedula,
                        dupPartner,
                        verificarDuplicado,
                      })}
                    {currentStep === 2 &&
                      renderStep2({
                        formData,
                        errors,
                        update,
                        selectedCategory,
                        categoryPool: categoriesForDistance,
                        selectedDistance,
                        calculatedAge,
                        showGarmentSection,
                        garmentIsMaillot,
                        garmentOptional,
                        event,
                        currency: effectiveCurrency,
                        bcvRates,
                        duplaMode,
                        partnerAge,
                        categoriaSugerida,
                        alternativasCategoria,
                        esEleccionManual,
                      })}
                    {currentStep === 3 &&
                      renderStep3({
                        formData,
                        errors,
                        update,
                        event,
                        bcvRate,
                        bcvSource,
                        rateLoading,
                        totalUSD,
                        totalBs,
                        currency: effectiveCurrency,
                        selectedPaymentMethod,
                        metodosDisponibles,
                        visibleAccounts,
                        waiverAccepted,
                        setWaiverAccepted,
                        reglamentoAccepted,
                        setReglamentoAccepted,
                        setErrors,
                        duplaMode,
                        perPersonBase,
                      })}
                  </motion.div>
                </AnimatePresence>
              </div>

              {/* Verificación humana OBLIGATORIA (Cloudflare Turnstile) —
                  visible solo en el Paso 3, encima de «Finalizar Inscripción».
                  Tema claro para el fondo gris del wizard. */}
              {currentStep === TOTAL_STEPS && (
                <div id="turnstile-block" className="px-6 pt-2">
                  <TurnstileWidget
                    ref={captchaRef}
                    onToken={setCaptchaToken}
                    action="inscripcion-evento"
                    theme="light"
                  />
                </div>
              )}

              {/* Navigation */}
              <div className="flex flex-col-reverse gap-3 border-t border-gray-100 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
                <Button
                  variant="outline"
                  onClick={handlePrev}
                  disabled={currentStep === 1}
                  className="gap-2"
                >
                  <ChevronLeft className="size-4" /> Anterior
                </Button>

                <div className="flex items-center gap-2 text-xs text-gray-400">
                  {STEPS.map((s) => (
                    <span
                      key={s.id}
                      className={`h-1.5 rounded-full transition-all ${
                        s.id === currentStep
                          ? "w-6 bg-red-500"
                          : s.id < currentStep
                          ? "w-3 bg-red-300"
                          : "w-3 bg-gray-200"
                      }`}
                    />
                  ))}
                </div>

                {currentStep < TOTAL_STEPS ? (
                  <Button
                    onClick={handleNext}
                    className="gradient-primary gap-2 text-white hover:opacity-95"
                  >
                    Siguiente <ChevronRight className="size-4" />
                  </Button>
                ) : (
                  <Button
                    onClick={handleSubmit}
                    disabled={submitting}
                    className="gradient-primary gap-2 text-white hover:opacity-95"
                  >
                    {submitting ? (
                      <>
                        <VbrLoader className="size-4" /> Procesando…
                      </>
                    ) : (
                      <>
                        <Check className="size-4" /> Finalizar Inscripción
                      </>
                    )}
                  </Button>
                )}
              </div>
            </Card>
          </main>

          <aside className="lg:col-span-1">
            <OrderSummary
              eventName={event.title}
              eventDate={event.date}
              eventLocation={event.location}
              sportType={event.sportType}
              participantName={participantName}
              categoryName={selectedCategory?.name ?? null}
              shirtSize={showGarmentSection ? formData.shirtSize || null : null}
              garmentLabel={garmentIsMaillot ? "maillot/jersey" : undefined}
              subtotalUSD={subtotalUSD}
              shirtExtraUSD={shirtExtraUSD}
              totalUSD={totalUSD}
              currency={effectiveCurrency}
              bcvRate={bcvRate}
              bcvRateSource={bcvSource}
              totalBs={totalBs}
              paymentMethodLabel={selectedPaymentMethod?.label ?? null}
              currentStep={currentStep}
              totalSteps={TOTAL_STEPS}
            />
          </aside>
        </div>
      </div>
    </div>
  );
}

// ============================================================
// Step indicator
// ============================================================

function StepIndicator({ currentStep }: { currentStep: number }) {
  return (
    <div className="mb-6">
      <div className="flex items-center justify-between gap-1">
        {STEPS.map((step, i) => {
          const Icon = step.icon;
          const isActive = step.id === currentStep;
          const isDone = step.id < currentStep;
          return (
            <div
              key={step.id}
              className="flex flex-1 flex-col items-center text-center"
            >
              <div className="flex w-full items-center">
                {i > 0 && (
                  <div
                    className={`h-0.5 flex-1 ${
                      step.id <= currentStep ? "bg-red-500" : "bg-gray-200"
                    }`}
                  />
                )}
                <div
                  className={`flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold transition-all duration-300 ${
                    isDone
                      ? "bg-red-500 text-white"
                      : isActive
                      ? "gradient-primary text-white ring-4 ring-red-100"
                      : "bg-gray-200 text-gray-500"
                  }`}
                >
                  {isDone ? (
                    <Check className="size-4" />
                  ) : (
                    <Icon className="size-4" />
                  )}
                </div>
                {i < STEPS.length - 1 && (
                  <div
                    className={`h-0.5 flex-1 ${
                      step.id < currentStep ? "bg-red-500" : "bg-gray-200"
                    }`}
                  />
                )}
              </div>
              <span
                className={`mt-1.5 hidden text-[10px] leading-tight sm:block ${
                  isActive ? "font-semibold text-red-700" : "text-gray-400"
                }`}
              >
                {step.shortLabel}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ============================================================
// Field error helper
// ============================================================

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p className="mt-1.5 flex items-center gap-1 text-xs text-red-600">
      <AlertCircle className="size-3 shrink-0" />
      {message}
    </p>
  );
}

function RequiredMark() {
  // req-star: marca CSS que el estilo global usa para destacar TODO el grupo
  // obligatorio (borde más definido, fondo sutil vacío, etiqueta reforzada,
  // target táctil 44px en móvil) — ver «Campos OBLIGATORIOS» en globals.css.
  return <span className="ml-0.5 text-red-500 req-star">*</span>;
}

// ============================================================
// Paso 1: Datos del Corredor (identidad + contacto + ubicación + emergencia)
// ============================================================

interface Step1Props {
  formData: RegFormData;
  lookupInfo: { nombre: string } | null;
  calculatedAge: number | null;
  birthDateIssue: string | null;
  /** Diagnóstico COMPLETO de la fecha (sanity + bloqueo por edad de
   *  competencia bajo la regla del evento) — manda sobre birthDateIssue */
  fechaNacimientoIssue: string | null;
  /** Límites min/max del <input type="date"> de nacimiento, derivados de
   *  las categorías del evento configuradas en el panel (rango dinámico). */
  limitesFechaNacimiento: { min?: string; max: string };
  errors: Partial<Record<keyof RegFormData | "waiverAccepted" | "reglamentoAccepted", string>>;
  update: <K extends keyof RegFormData>(field: K, value: RegFormData[K]) => void;
  handleCedulaChange: (value: string) => void;
  /** Evento: pestañas de distancia (MODALIDAD/DISTANCIA se eligen PRIMERO) */
  event: RegEvent;
  /** Tasas BCV para mostrar el precio Bs por distancia */
  bcvRates: { USD: number | null; EUR: number | null };
  /** Selector ÚNICO de modalidad: self · other · dupla */
  onModalityChange: (v: "self" | "other" | "dupla") => void;
  /** Modalidad dupla (2 integrantes que compiten juntos) */
  duplaMode: boolean;
  /** ¿El evento/pestaña elegida tiene categorías Dupla? Si no, la tarjeta
   *  "Dupla / Pareja" se OCULTA y quedan solo las opciones individuales */
  duplaAvailable: boolean;
  /** Integrante 2: edad en vivo + diagnóstico de fecha + lookup */
  partnerAge: number | null;
  partnerBirthDateIssue: string | null;
  /** Bloqueo conjunto por edades de competencia (dupla) */
  partnerFechaNacimientoIssue: string | null;
  partnerLookupInfo: { nombre: string } | null;
  handlePartnerCedulaChange: (value: string) => void;
  /** Identidad: documento de la sesión cuando NO coincide con el escrito
   *  en modo "Para mí" (null = sin conflicto o sin guard aplicable) */
  sessionIdentityDoc: string | null;
  /** Validación temprana de cédula duplicada: estado del titular
   *  (idle · checking · dup = BLOQUEA avance · error = fail-open) */
  dupCedula: "idle" | "checking" | "dup" | "error";
  /** Igual, para el INTEGRANTE 2 de la dupla */
  dupPartner: "idle" | "checking" | "dup" | "error";
  /** Consulta al servidor si la cédula ya tiene inscripción en este evento */
  verificarDuplicado: (cedula: string, quien: "titular" | "partner") => void;
}

function renderStep1({
  formData,
  lookupInfo,
  calculatedAge,
  birthDateIssue,
  fechaNacimientoIssue,
  limitesFechaNacimiento,
  errors,
  update,
  handleCedulaChange,
  event,
  bcvRates,
  onModalityChange,
  duplaMode,
  duplaAvailable,
  partnerAge,
  partnerBirthDateIssue,
  partnerFechaNacimientoIssue,
  partnerLookupInfo,
  handlePartnerCedulaChange,
  sessionIdentityDoc,
  dupCedula,
  dupPartner,
  verificarDuplicado,
}: Step1Props) {
  // ── Inicio limpio: primero la CÉDULA ──
  // El formulario NO despliega los datos personales hasta que hay una cédula
  // escrita (≥ 4 dígitos) o el perfil ya vino cargado (sesión / lookup).
  // Así el atleta ve un formulario limpio que pide primero su documento.
  const cedulaDigits = formData.cedula.replace(/\D/g, "").length;
  const datosVisibles = cedulaDigits >= 4 || !!lookupInfo;
  // Modalidad/Distancia se eligen PRIMERO (el organizador puede combinar
  // Triatlón, Duatlón, Acuatlón… con cualquier distancia en el mismo evento)
  const dists = event.distances || [];
  const hasModalidades = dists.some((d) => (d.modalidad || "").trim() !== "");

  return (
    <div className="space-y-6">
      {/* ── Modalidad de inscripción (selector ÚNICO fusionado) ──
          Fusiona el antiguo "¿Para quién es esta inscripción?" y
          "Modalidad" en UN solo selector de 3 opciones. */}
      <div>
        <Label className="mb-2 block text-sm font-semibold text-gray-700">
          Modalidad de inscripción
        </Label>
        <RadioGroup
          value={duplaMode ? "dupla" : formData.registrationType}
          onValueChange={(v) =>
            onModalityChange(v as "self" | "other" | "dupla")
          }
          className={`grid gap-3 ${
            duplaAvailable ? "sm:grid-cols-3" : "sm:grid-cols-2"
          }`}
        >
          <label
            htmlFor="reg-self"
            className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-all ${
              !duplaMode && formData.registrationType === "self"
                ? "border-red-500 bg-red-50/60 ring-2 ring-red-100"
                : "border-gray-200 bg-white hover:border-gray-300"
            }`}
          >
            <RadioGroupItem value="self" id="reg-self" className="mt-0.5" />
            <div className="flex-1">
              <div className="flex items-center gap-2">
                <User className="size-4 text-red-600" />
                <span className="font-semibold text-gray-900">Para mí</span>
                <span className="text-[10px] font-semibold uppercase text-gray-400">
                  Individual
                </span>
              </div>
              <p className="mt-1 text-xs text-gray-500">
                Cargaré automáticamente los datos de tu perfil.
              </p>
            </div>
          </label>

          <label
            htmlFor="reg-other"
            className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-all ${
              !duplaMode && formData.registrationType === "other"
                ? "border-red-500 bg-red-50/60 ring-2 ring-red-100"
                : "border-gray-200 bg-white hover:border-gray-300"
            }`}
          >
            <RadioGroupItem value="other" id="reg-other" className="mt-0.5" />
            <div className="flex-1">
              <div className="flex items-center gap-2">
                <Users className="size-4 text-red-600" />
                <span className="font-semibold text-gray-900">
                  Para otra persona
                </span>
                <span className="text-[10px] font-semibold uppercase text-gray-400">
                  Individual
                </span>
              </div>
              <p className="mt-1 text-xs text-gray-500">
                Completa manualmente los datos del participante.
              </p>
            </div>
          </label>

          {/* TARJETA DUPLA — SOLO cuando el evento/pestaña elegida tiene
              categorías en modalidad Dupla (por nombre o MODALIDAD DUPLA).
              En eventos 100% individuales la opción no se muestra y el
              selector queda en "Para mí" (individual válido por defecto).
              Los eventos CON duplas conservan el flujo completo intacto. */}
          {duplaAvailable && (
            <label
              htmlFor="reg-dupla"
              className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-all ${
                duplaMode
                  ? "border-red-500 bg-red-50/60 ring-2 ring-red-100"
                  : "border-gray-200 bg-white hover:border-gray-300"
              }`}
            >
              <RadioGroupItem value="dupla" id="reg-dupla" className="mt-0.5" />
              <div className="flex-1">
                <div className="flex items-center gap-2">
                  <Users className="size-4 text-red-600" />
                  <span className="font-semibold text-gray-900">
                    Dupla / Pareja
                  </span>
                  <span className="text-[10px] font-semibold uppercase text-gray-400">
                    2 integrantes
                  </span>
                </div>
                <p className="mt-1 text-xs text-gray-500">
                  Categoría compartida, cobro por persona y UN dorsal para cada
                  integrante (pago único para el par).
                </p>
              </div>
            </label>
          )}
        </RadioGroup>

        {lookupInfo && (
          <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-800">
            <p className="flex items-center gap-1.5 font-semibold">
              <UserCheck className="size-3.5" />
              ¡Bienvenido(a) de vuelta, {lookupInfo.nombre}!
            </p>
            <p className="mt-0.5 leading-relaxed">
              Cargamos automáticamente tus datos guardados de inscripciones
              anteriores. Si cambió tu teléfono, ciudad, club u otro dato,
              modifícalo aquí — se actualizará tu perfil.
            </p>
          </div>
        )}
      </div>

      {/* ── MODALIDAD / DISTANCIA — decisión inmediatamente después de la
          Modalidad de inscripción (Para mí / Para otra persona). Cada
          pestaña es una combinación libre modalidad+distancia configurada
          por el organizador (Triatlón 5K, Duatlón 10K, 21K, 1 Milla…).
          Agotada = deshabilitada. */}
      {dists.length > 0 && (
        <>
          <Separator />
        <div>
          <div className="mb-3">
            <h3 className="flex items-center gap-2 text-sm font-bold text-gray-900">
              <Route className="size-4 text-red-600" />{" "}
              {hasModalidades ? "Elige tu modalidad / distancia" : "Elige tu distancia"}
              <RequiredMark />
            </h3>
            <p className="text-xs text-gray-500">
              {hasModalidades
                ? "Cada modalidad/distancia tiene su propio cupo, precio y categorías."
                : "Cada distancia tiene su propio cupo, precio y categorías."}
            </p>
          </div>
          <div
            className="grid grid-cols-1 sm:grid-cols-2 gap-3"
            role="radiogroup"
            aria-label="Modalidad y distancia del evento"
          >
            {dists.map((d) => {
              const isSelected = formData.distanceId === d.id;
              const disabled = !!d.soldOut;
              const remaining =
                d.remaining != null
                  ? d.remaining
                  : d.maxParticipants > 0
                    ? Math.max(0, d.maxParticipants - (d.taken || 0))
                    : null;
              const modalidad = (d.modalidad || "").trim();
              return (
                <button
                  key={d.id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  disabled={disabled}
                  onClick={() => update("distanceId", d.id)}
                  className={`flex items-center justify-between gap-3 rounded-xl border-2 p-4 text-left transition-all ${
                    isSelected
                      ? "border-red-500 bg-red-50 ring-2 ring-red-100"
                      : disabled
                        ? "border-gray-200 bg-gray-100 opacity-60 cursor-not-allowed"
                        : "border-gray-200 bg-white hover:border-gray-300 cursor-pointer"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      {modalidad && (
                        <span className="text-[10px] font-semibold uppercase text-orange-600 bg-orange-50 border border-orange-200 rounded px-1.5 py-0.5">
                          {modalidad}
                        </span>
                      )}
                      <span className="text-base font-bold text-gray-900">
                        {d.label}
                      </span>
                      {d.isRecreativa && (
                        <span className="text-[10px] font-semibold uppercase text-purple-600 bg-purple-50 border border-purple-200 rounded px-1.5 py-0.5">
                          Recreativa
                        </span>
                      )}
                      {d.distanceKm != null && (
                        <span className="text-[11px] text-gray-500">
                          {d.distanceKm} km
                        </span>
                      )}
                    </div>
                    <p
                      className={`mt-1 text-xs font-medium ${
                        disabled
                          ? "text-red-600"
                          : remaining != null
                            ? "text-emerald-700"
                            : "text-gray-400"
                      }`}
                    >
                      {disabled
                        ? "Agotada — cupo completo"
                        : remaining != null
                          ? `${remaining} cupo${remaining === 1 ? "" : "s"} disponible${remaining === 1 ? "" : "s"}`
                          : "Cupo disponible"}
                    </p>
                  </div>
                  {(() => {
                    const distCurRaw = (d.currency || event.currency || "USD").toUpperCase();
                    const distCur: "USD" | "EUR" | "COP" =
                      distCurRaw === "EUR" ? "EUR" : distCurRaw === "COP" ? "COP" : "USD";
                    const rate = bcvRates[distCur];
                    const price = d.price ?? 0;
                    const bs =
                      rate && rate > 0 && price > 0
                        ? Math.round(price * rate * 100) / 100
                        : null;
                    return (
                      <div className="shrink-0 text-right">
                        <p className="text-base font-bold text-red-600">
                          {distCur === "EUR" ? "€" : "$"}
                          {price.toFixed(2)}
                        </p>
                        <p className="text-[10px] uppercase text-gray-400">
                          {distCur}
                        </p>
                        {bs !== null && (
                          <p className="mt-0.5 text-[11px] font-semibold text-emerald-700">
                            ≈ Bs.{" "}
                            {bs.toLocaleString("es-VE", {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })}
                          </p>
                        )}
                      </div>
                    );
                  })()}
                </button>
              );
            })}
          </div>
          <FieldError message={errors.distanceId} />
        </div>
        </>
      )}

      <Separator />

      {/* ── PRIMERO el documento (tipo + número) ── */}
      <div>
        <Label className="mb-1.5 block">
          <Hash className="size-3.5" /> Tipo de documento
          <RequiredMark />
        </Label>
        <div className="grid grid-cols-2 gap-2">
          {TIPOS_DOCUMENTO.map((t) => (
            <button
              key={t.value}
              type="button"
              onClick={() => update("documentType", t.value)}
              className={`rounded-xl border-2 px-3 py-2.5 text-sm font-semibold transition-all ${
                formData.documentType === t.value
                  ? "border-red-500 bg-red-50 text-red-700 ring-2 ring-red-100"
                  : "border-gray-200 bg-white text-gray-600 hover:border-gray-300"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div>
        <Label htmlFor="cedula" className="mb-1.5 block">
          <Hash className="size-3.5" />{" "}
          {formData.documentType === "PASAPORTE"
            ? "Número de pasaporte"
            : formData.documentType === "OTRO"
              ? "Número de documento"
              : "Cédula de identidad"}
          <RequiredMark />
        </Label>
        <Input
          id="cedula"
          value={formData.cedula}
          onChange={(e) => handleCedulaChange(e.target.value)}
          onBlur={() => verificarDuplicado(formData.cedula, "titular")}
          placeholder={placeholderDocumento(formData.documentType)}
          autoComplete="off"
          aria-invalid={!!errors.cedula}
        />
        <FieldError message={errors.cedula} />
        {/* Validación temprana de duplicado: consulta al salir del campo
            (onBlur) y en el debounce del lookup. Si el servidor confirma que
            esta cédula ya tiene inscripción en ESTE evento → alerta clara y
            el avance queda BLOQUEADO (validateStep + handleSubmit). */}
        {dupCedula === "checking" && (
          <p className="mt-2 flex items-center gap-1.5 text-xs text-gray-500">
            <VbrLoader className="size-3.5" /> Verificando documento en este evento…
          </p>
        )}
        {dupCedula === "dup" && (
          <div
            className="mt-2 flex items-start gap-1.5 rounded-md border border-red-300 bg-red-50 px-2.5 py-2 text-xs text-red-800"
            role="alert"
          >
            <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
            <p className="leading-relaxed">
              <span className="font-semibold">
                Ya te encuentras inscrito en este evento con este número de
                documento.
              </span>{" "}
              No puedes registrar una segunda inscripción. Si crees que es un
              error, contacta a la organización.
            </p>
          </div>
        )}
        {/* Identidad EN VIVO: "Para mí" con sesión iniciada y un documento
            ajeno → aviso claro mientras escribe (antes de intentar avanzar). */}
        {sessionIdentityDoc && (
          <div className="mt-2 flex items-start gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-2 text-xs text-amber-800">
            <Info className="mt-0.5 size-3.5 shrink-0" />
            <p className="leading-relaxed">
              <span className="font-semibold">
                Este documento no coincide con tu sesión iniciada (Documento{" "}
                {sessionIdentityDoc}).
              </span>{" "}
              Si estás inscribiendo a otra persona, cambia la Modalidad de
              inscripción a «Para otra persona» — o esa persona puede crear su
              propia cuenta e inscribirse desde su sesión.
            </p>
          </div>
        )}
        {!datosVisibles && !sessionIdentityDoc && (
          <p className="mt-2 flex items-center gap-1.5 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-2">
            <KeyRound className="size-3.5 shrink-0" />
            Escribe el número para comenzar — si ya participaste con nosotros,
            tus datos se cargan automáticamente.
          </p>
        )}
      </div>

      {/* Personal fields — se despliegan DESPUÉS de la cédula */}
      <div className={datosVisibles ? "grid gap-4 sm:grid-cols-2" : "hidden"}>
        <div>
          <Label htmlFor="genero" className="mb-1.5 block">
            <User className="size-3.5" /> Género
            <RequiredMark />
          </Label>
          <Select
            value={formData.genero}
            onValueChange={(v) => update("genero", v)}
          >
            <SelectTrigger className="w-full" aria-invalid={!!errors.genero}>
              <SelectValue placeholder="Selecciona…" />
            </SelectTrigger>
            <SelectContent>
              {GENDERS.map((g) => (
                <SelectItem key={g.value} value={g.value}>
                  {g.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <FieldError message={errors.genero} />
        </div>

        <div>
          <Label htmlFor="nombres" className="mb-1.5 block">
            <User className="size-3.5" /> Nombres
            <RequiredMark />
          </Label>
          <Input
            id="nombres"
            value={formData.nombres}
            onChange={(e) => update("nombres", e.target.value)}
            placeholder="Nombres"
            aria-invalid={!!errors.nombres}
          />
          <FieldError message={errors.nombres} />
        </div>

        <div>
          <Label htmlFor="apellidos" className="mb-1.5 block">
            <User className="size-3.5" /> Apellidos
            <RequiredMark />
          </Label>
          <Input
            id="apellidos"
            value={formData.apellidos}
            onChange={(e) => update("apellidos", e.target.value)}
            placeholder="Apellidos"
            aria-invalid={!!errors.apellidos}
          />
          <FieldError message={errors.apellidos} />
        </div>

        <div>
          <Label htmlFor="fechaNacimiento" className="mb-1.5 block">
            <Calendar className="size-3.5" /> Fecha de nacimiento
            <RequiredMark />
          </Label>
          <Input
            id="fechaNacimiento"
            type="date"
            value={formData.fechaNacimiento}
            onChange={(e) => update("fechaNacimiento", e.target.value)}
            min={limitesFechaNacimiento.min}
            max={limitesFechaNacimiento.max}
            aria-invalid={!!errors.fechaNacimiento || !!fechaNacimientoIssue}
          />
          <FieldError message={errors.fechaNacimiento} />
        </div>

        <div>
          <Label className="mb-1.5 block">
            <Trophy className="size-3.5" /> Edad de competencia
          </Label>
          <div
            className={`flex h-9 items-center rounded-md border px-3 text-sm ${
              fechaNacimientoIssue
                ? "border-red-300 bg-red-50"
                : "border-gray-200 bg-gray-50"
            }`}
          >
            {calculatedAge !== null ? (
              <span
                className={`font-semibold ${
                  fechaNacimientoIssue ? "text-red-600" : "text-gray-800"
                }`}
              >
                {edadTexto(calculatedAge)}
              </span>
            ) : (
              <span className="text-gray-400">
                Se calculará al ingresar la fecha
              </span>
            )}
          </div>
          {/* Regla del evento: cómo se calcula la edad de competencia que
              rige categorías y bloqueos (Año Calendario por defecto). */}
          <p className="mt-1 text-xs text-muted-foreground">
            {(event.ageCalcMode || "calendar_year") !== "event_day"
              ? "Regla del evento: Año Calendario — se toma la edad que cumples durante el año de la carrera (hasta el 31 de diciembre)."
              : "Regla del evento: edad exacta cumplida al día de la carrera."}
          </p>
          {fechaNacimientoIssue && (
            <p className="mt-1 flex items-center gap-1 text-xs font-medium text-red-600">
              <AlertCircle className="size-3" /> {fechaNacimientoIssue}
            </p>
          )}
        </div>

        <div>
          <Label htmlFor="email" className="mb-1.5 block">
            <Mail className="size-3.5" /> Correo electrónico
            <RequiredMark />
          </Label>
          <Input
            id="email"
            type="email"
            value={formData.email}
            onChange={(e) => update("email", e.target.value)}
            placeholder="correo@ejemplo.com"
            aria-invalid={!!errors.email}
          />
          <FieldError message={errors.email} />
        </div>

        <div>
          <Label htmlFor="telefono" className="mb-1.5 block">
            <Phone className="size-3.5" /> Teléfono / WhatsApp
            <RequiredMark />
          </Label>
          <div className="flex gap-2">
            <Select
              value={formData.phoneCode || "__otro__"}
              onValueChange={(v) => {
                const cod = v === "__otro__" ? "" : v;
                update("phoneCode", cod);
                const numero = splitTelefono(
                  formData.telefono,
                  formData.phoneCode
                ).numero;
                update("telefono", joinTelefono(cod, numero));
              }}
            >
              <SelectTrigger
                className="w-[150px] shrink-0"
                aria-label="Código internacional"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="max-h-72 overflow-y-auto">
                {CODIGOS_TELEFONO.map((c) => (
                  <SelectItem
                    key={c.label}
                    value={c.codigo || "__otro__"}
                  >
                    {c.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input
              id="telefono"
              value={
                splitTelefono(formData.telefono, formData.phoneCode).numero
              }
              onChange={(e) =>
                update(
                  "telefono",
                  joinTelefono(formData.phoneCode, e.target.value)
                )
              }
              placeholder="412-1234567"
              aria-invalid={!!errors.telefono}
            />
          </div>
          {formData.phoneCode === "" && (
            <p className="mt-1 text-xs text-muted-foreground">
              Escribe el número completo con su código (+XX XXX…)
            </p>
          )}
          <FieldError message={errors.telefono} />
        </div>

        <div>
          <Label htmlFor="pais" className="mb-1.5 block">
            <MapPin className="size-3.5" /> País
            <RequiredMark />
          </Label>
          <Select
            value={formData.pais || "Venezuela"}
            onValueChange={(v) => {
              update("pais", v);
              // El código internacional acompaña al país elegido — y el
              // teléfono guardado se recompone con el nuevo prefijo
              const nuevoCodigo = codigoParaPais(v);
              update("phoneCode", nuevoCodigo);
              const numero = splitTelefono(
                formData.telefono,
                formData.phoneCode
              ).numero;
              update("telefono", joinTelefono(nuevoCodigo, numero));
            }}
          >
            <SelectTrigger className="w-full" aria-invalid={!!errors.pais}>
              <SelectValue placeholder="Selecciona un país" />
            </SelectTrigger>
            <SelectContent className="max-h-72 overflow-y-auto">
              {PAISES_RESIDENCIA.map((p) => (
                <SelectItem key={p} value={p}>
                  {p}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <FieldError message={errors.pais} />
        </div>

        <div>
          <Label htmlFor="estado" className="mb-1.5 block">
            <MapPin className="size-3.5" />{" "}
            {formData.pais === "Venezuela" || !formData.pais
              ? "Estado"
              : "Estado / Provincia / Región"}
            <RequiredMark />
          </Label>
          {formData.pais === "Venezuela" || !formData.pais ? (
            <Select
              value={formData.estado}
              onValueChange={(v) => update("estado", v)}
            >
              <SelectTrigger className="w-full" aria-invalid={!!errors.estado}>
                <SelectValue placeholder="Selecciona un estado" />
              </SelectTrigger>
              <SelectContent className="max-h-72 overflow-y-auto">
                {ESTADOS_VENEZUELA.map((e) => (
                  <SelectItem key={e.iso} value={e.nombre}>
                    {e.nombre}
                    <span className="ml-1 text-xs text-gray-400">
                      — {e.capital}
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <Input
              id="estado"
              value={formData.estado}
              onChange={(e) => update("estado", e.target.value)}
              placeholder="Ej. Cundinamarca, Florida…"
              aria-invalid={!!errors.estado}
            />
          )}
          <FieldError message={errors.estado} />
        </div>

        <div>
          <Label htmlFor="ciudad" className="mb-1.5 block">
            <Building2 className="size-3.5" /> Ciudad
            <RequiredMark />
          </Label>
          <Input
            id="ciudad"
            value={formData.ciudad}
            onChange={(e) => update("ciudad", e.target.value)}
            placeholder="Ej. Maracay"
            aria-invalid={!!errors.ciudad}
          />
          <FieldError message={errors.ciudad} />
        </div>
      </div>

      {/* ── Integrante 2 de la DUPLA (mismas reglas y lookup que el titular) ── */}
      {duplaMode && datosVisibles && (
        <div className="space-y-4 rounded-xl border-2 border-red-200 bg-red-50/40 p-4 sm:p-5">
          <div className="flex items-center gap-2">
            <div className="flex size-8 items-center justify-center rounded-lg bg-red-100 text-red-600">
              <Users className="size-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-gray-900">
                Integrante 2 — compañero/a de dupla
              </h3>
              <p className="text-xs text-gray-500">
                Se valida igual que el titular. La categoría se elige para que
                AMBOS sean elegibles y cada uno recibirá su dorsal.
              </p>
            </div>
          </div>

          <div>
            <Label htmlFor="partnerDocumentType" className="mb-1.5 block">
              <Hash className="size-3.5" /> Tipo de documento
              <RequiredMark />
            </Label>
            <div className="grid grid-cols-2 gap-2">
              {TIPOS_DOCUMENTO.map((t) => (
                <button
                  key={t.value}
                  type="button"
                  onClick={() => update("partnerDocumentType", t.value)}
                  className={`rounded-xl border-2 px-3 py-2.5 text-sm font-semibold transition-all ${
                    formData.partnerDocumentType === t.value
                      ? "border-red-500 bg-red-50 text-red-700 ring-2 ring-red-100"
                      : "border-gray-200 bg-white text-gray-600 hover:border-gray-300"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <Label htmlFor="partnerCedula" className="mb-1.5 block">
              <Hash className="size-3.5" />{" "}
              {formData.partnerDocumentType === "PASAPORTE"
                ? "Número de pasaporte"
                : formData.partnerDocumentType === "OTRO"
                  ? "Número de documento"
                  : "Cédula de identidad"}
              <RequiredMark />
            </Label>
            <Input
              id="partnerCedula"
              value={formData.partnerCedula}
              onChange={(e) => handlePartnerCedulaChange(e.target.value)}
              onBlur={() => verificarDuplicado(formData.partnerCedula, "partner")}
              placeholder={placeholderDocumento(formData.partnerDocumentType)}
              autoComplete="off"
              aria-invalid={!!errors.partnerCedula}
            />
            <FieldError message={errors.partnerCedula} />
            {dupPartner === "checking" && (
              <p className="mt-2 flex items-center gap-1.5 text-xs text-gray-500">
                <VbrLoader className="size-3.5" /> Verificando documento en este evento…
              </p>
            )}
            {dupPartner === "dup" && (
              <div
                className="mt-2 flex items-start gap-1.5 rounded-md border border-red-300 bg-red-50 px-2.5 py-2 text-xs text-red-800"
                role="alert"
              >
                <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
                <p className="leading-relaxed">
                  <span className="font-semibold">
                    Ya se encuentra inscrito en este evento con este número de
                    documento.
                  </span>{" "}
                  No puede registrar una segunda inscripción — usa otro
                  integrante. Si crees que es un error, contacta a la
                  organización.
                </p>
              </div>
            )}
            {partnerLookupInfo && (
              <div className="mt-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                <p className="flex items-center gap-1.5 font-semibold">
                  <UserCheck className="size-3.5" />
                  ¡Encontrado: {partnerLookupInfo.nombre}!
                </p>
                <p className="mt-0.5 leading-relaxed">
                  Cargamos sus datos guardados automáticamente.
                </p>
              </div>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label className="mb-1.5 block">
                <User className="size-3.5" /> Género
                <RequiredMark />
              </Label>
              <Select
                value={formData.partnerGenero}
                onValueChange={(v) => update("partnerGenero", v)}
              >
                <SelectTrigger className="w-full" aria-invalid={!!errors.partnerGenero}>
                  <SelectValue placeholder="Selecciona…" />
                </SelectTrigger>
                <SelectContent>
                  {GENDERS.map((g) => (
                    <SelectItem key={g.value} value={g.value}>
                      {g.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldError message={errors.partnerGenero} />
            </div>

            <div>
              <Label htmlFor="partnerNombres" className="mb-1.5 block">
                <User className="size-3.5" /> Nombres
                <RequiredMark />
              </Label>
              <Input
                id="partnerNombres"
                value={formData.partnerNombres}
                onChange={(e) => update("partnerNombres", e.target.value)}
                placeholder="Nombres"
                aria-invalid={!!errors.partnerNombres}
              />
              <FieldError message={errors.partnerNombres} />
            </div>

            <div>
              <Label htmlFor="partnerApellidos" className="mb-1.5 block">
                <User className="size-3.5" /> Apellidos
                <RequiredMark />
              </Label>
              <Input
                id="partnerApellidos"
                value={formData.partnerApellidos}
                onChange={(e) => update("partnerApellidos", e.target.value)}
                placeholder="Apellidos"
                aria-invalid={!!errors.partnerApellidos}
              />
              <FieldError message={errors.partnerApellidos} />
            </div>

            <div>
              <Label htmlFor="partnerFechaNacimiento" className="mb-1.5 block">
                <Calendar className="size-3.5" /> Fecha de nacimiento
                <RequiredMark />
              </Label>
              <Input
                id="partnerFechaNacimiento"
                type="date"
                value={formData.partnerFechaNacimiento}
                onChange={(e) => update("partnerFechaNacimiento", e.target.value)}
                min={limitesFechaNacimiento.min}
                max={limitesFechaNacimiento.max}
                aria-invalid={!!errors.partnerFechaNacimiento || !!partnerFechaNacimientoIssue}
              />
              <FieldError message={errors.partnerFechaNacimiento} />
            </div>

            <div>
              <Label className="mb-1.5 block">
                <Trophy className="size-3.5" /> Edad de competencia
              </Label>
              <div
                className={`flex h-9 items-center rounded-md border px-3 text-sm ${
                  partnerFechaNacimientoIssue
                    ? "border-red-300 bg-red-50"
                    : "border-gray-200 bg-gray-50"
                }`}
              >
                {partnerAge !== null ? (
                  <span
                    className={`font-semibold ${
                      partnerFechaNacimientoIssue ? "text-red-600" : "text-gray-800"
                    }`}
                  >
                    {edadTexto(partnerAge)}
                  </span>
                ) : (
                  <span className="text-gray-400">
                    Se calculará al ingresar la fecha
                  </span>
                )}
              </div>
              {partnerFechaNacimientoIssue && (
                <p className="mt-1 flex items-center gap-1 text-xs font-medium text-red-600">
                  <AlertCircle className="size-3" /> {partnerFechaNacimientoIssue}
                </p>
              )}
            </div>

            <div>
              <Label htmlFor="partnerEmail" className="mb-1.5 block">
                <Mail className="size-3.5" /> Correo electrónico
                <RequiredMark />
              </Label>
              <Input
                id="partnerEmail"
                type="email"
                value={formData.partnerEmail}
                onChange={(e) => update("partnerEmail", e.target.value)}
                placeholder="correo@ejemplo.com"
                aria-invalid={!!errors.partnerEmail}
              />
              <FieldError message={errors.partnerEmail} />
            </div>

            <div>
              <Label htmlFor="partnerTelefono" className="mb-1.5 block">
                <Phone className="size-3.5" /> Teléfono
                <RequiredMark />
              </Label>
              <Input
                id="partnerTelefono"
                value={formData.partnerTelefono}
                onChange={(e) => update("partnerTelefono", e.target.value)}
                placeholder="0412-7654321"
                aria-invalid={!!errors.partnerTelefono}
              />
              <FieldError message={errors.partnerTelefono} />
            </div>
          </div>
        </div>
      )}

      <Separator />

      {/* Emergency contact */}
      <div>
        <div className="mb-3 flex items-center gap-2">
          <div className="flex size-8 items-center justify-center rounded-lg bg-red-50 text-red-600">
            <Heart className="size-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-gray-900">
              Contacto de emergencia
            </h3>
            <p className="text-xs text-gray-500">
              Persona a notificar en caso de incidente durante el evento.
            </p>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Label htmlFor="emergName" className="mb-1.5 block">
              <User className="size-3.5" /> Nombre completo
              <RequiredMark />
            </Label>
            <Input
              id="emergName"
              value={formData.emergName}
              onChange={(e) => update("emergName", e.target.value)}
              placeholder="Nombre y apellido del contacto"
              aria-invalid={!!errors.emergName}
            />
            <FieldError message={errors.emergName} />
          </div>

          <div>
            <Label htmlFor="emergPhone" className="mb-1.5 block">
              <Phone className="size-3.5" /> Teléfono
              <RequiredMark />
            </Label>
            <Input
              id="emergPhone"
              value={formData.emergPhone}
              onChange={(e) => update("emergPhone", e.target.value)}
              placeholder="0414-1234567"
              aria-invalid={!!errors.emergPhone}
            />
            <FieldError message={errors.emergPhone} />
          </div>

          <div>
            <Label htmlFor="emergRelation" className="mb-1.5 block">
              <Users className="size-3.5" /> Parentesco
              <RequiredMark />
            </Label>
            <Select
              value={formData.emergRelation}
              onValueChange={(v) => update("emergRelation", v)}
            >
              <SelectTrigger
                className="w-full"
                aria-invalid={!!errors.emergRelation}
              >
                <SelectValue placeholder="Selecciona…" />
              </SelectTrigger>
              <SelectContent className="max-h-72 overflow-y-auto">
                {PARENTESCOS.map((p) => (
                  <SelectItem key={p} value={p}>
                    {p}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError message={errors.emergRelation} />
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================
// Paso 2: Categoría y Talla (club + categoría automática + franela)
// ============================================================

interface Step2Props {
  formData: RegFormData;
  errors: Partial<Record<keyof RegFormData | "waiverAccepted" | "reglamentoAccepted", string>>;
  update: <K extends keyof RegFormData>(field: K, value: RegFormData[K]) => void;
  selectedCategory: RegCategory | null;
  /** Pool vigente de categorías de la pestaña (en dupla: SOLO categorías de dupla) */
  categoryPool: RegCategory[];
  /** Distancia elegida (muestra la casilla Discapacidad si la tiene habilitada) */
  selectedDistance?: RegDistance | null;
  calculatedAge: number | null;
  /** Prenda ÚNICA del kit (Módulo 6): visible cuando el evento la configura */
  showGarmentSection: boolean;
  /** La prenda del kit es maillot/jersey (Ajuste FIT) en lugar de franela */
  garmentIsMaillot: boolean;
  /** Opcional: muestra «No deseo ($0)» y cobra solo con talla elegida */
  garmentOptional: boolean;
  event: RegEvent;
  /** Divisa efectiva (pestaña elegida o evento) para mostrar precios */
  currency: "USD" | "EUR" | "COP";
  /** Tasas BCV vigentes para mostrar el monto en Bolívares por distancia */
  bcvRates: { USD: number | null; EUR: number | null; COP: number | null };
  /** Modalidad dupla: categoría compartida por los 2 integrantes */
  duplaMode: boolean;
  /** Edades de la dupla (integrante 2 — el 1 es calculatedAge) */
  partnerAge: number | null;
  /** Categoría por edad auto-asignada (base) — las alternativas giran en torno a ella */
  categoriaSugerida: RegCategory | null;
  /** «Otras categorías disponibles para ti»: alternativas compatibles con edad/sexo actuales */
  alternativasCategoria: RegCategory[];
  /** La selección actual es una alternativa elegida por el corredor (badge «Elegida por ti») */
  esEleccionManual: boolean;
}

function renderStep2({
  formData,
  errors,
  update,
  selectedCategory,
  categoryPool,
  selectedDistance,
  calculatedAge,
  showGarmentSection,
  garmentIsMaillot,
  garmentOptional,
  event,
  currency,
  bcvRates,
  duplaMode,
  partnerAge,
  categoriaSugerida,
  alternativasCategoria,
  esEleccionManual,
}: Step2Props) {
  // El campo de texto aparece en DOS casos: «Otro club (especificar)»
  // (escritura obligatoria) y «No encuentro mi club» (escritura OPCIONAL —
  // si el club no está en el listado el corredor puede teclearlo y se
  // guarda tal cual en la inscripción, sin bloquear el envío).
  const showClubOtro =
    formData.club === CLUB_OPCIONES_ESPECIALES[0] ||
    formData.club === CLUB_OPCIONES_ESPECIALES[1];
  const clubOtroObligatorio = formData.club === CLUB_OPCIONES_ESPECIALES[0];
  // ── TALLAS HABILITADAS DEL EVENTO (Módulo 6 · Kit): el selector público
  // muestra ÚNICAMENTE las tallas que el organizador activó para ESTE evento
  // (catálogo por evento); un evento legado sin configuración recibe el
  // fallback clásico (franela XS–XXL / maillot XS–3XL) sin fallar.
  const eventShirtSizes = shirtSizeOptionsForEvent(event, garmentIsMaillot);
  // Texto de la prenda ÚNICA según su configuración (Módulo 6): incluida sin
  // declinar u opcional con «No deseo ($0)»; el precio por prenda solo se
  // menciona cuando el organizador configuró uno.
  const curSym = currency === "EUR" ? "€" : "$";
  const garmentDecline = `“No deseo ${garmentIsMaillot ? "maillot" : "franela"}” ($0)`;
  const garmentHint = !garmentOptional
    ? garmentIsMaillot
      ? "Incluido en el kit del evento. Corte deportivo ceñido — consulta la guía de tallas."
      : "Incluida en el kit del evento."
    : event.shirtPrice && event.shirtPrice > 0
      ? `Opcional — costo adicional ${curSym}${(event.shirtPrice ?? 0).toFixed(2)} ${currency} por prenda. Si no la deseas, pulsa ${garmentDecline}.`
      : `Opcional — si no la deseas, pulsa ${garmentDecline}.`;
  // Discapacidad (Task B): la casilla SOLO aparece en distancias que la tienen
  // habilitada y SOLO en modalidad individual (en dupla se listan solo
  // categorías de dupla).
  const discapacidadAvailable =
    !duplaMode && selectedDistance?.discapacidad === true;
  const isDiscapacidadCategory = formData.discapacidad && discapacidadAvailable;
  // ── Clubes filtrados por la DISCIPLINA del evento (panel administrativo):
  // running/trail → atletismo + multi · ciclismo/mtb → ciclismo + multi ·
  // triatlón/virtual/desconocida → lista completa. Los grupos que quedan
  // vacíos con el filtro NO se pintan: el corredor jamás ve un encabezado
  // («Ciclismo») sin opciones debajo ni mezcla deportes que no le aplican.
  const clubesEvento = clubesParaDisciplina(event.sportType);
  const clubGrupos: { label: string; items: ClubDeportivo[] }[] = [
    { label: "Ciclismo", items: clubesEvento.filter((c) => c.tipo === "ciclismo") },
    { label: "Atletismo", items: clubesEvento.filter((c) => c.tipo === "atletismo") },
    { label: "Multi-deporte", items: clubesEvento.filter((c) => c.tipo === "multi") },
  ].filter((g) => g.items.length > 0);

  return (
    <div className="space-y-6">
      {/* ── Distancia: se elige PRIMERO, en el Paso 1 (antes del documento y
          las categorías) — el bloque vive en renderStep1. Aquí solo queda
          la categoría/prenda, ya acotada a la pestaña elegida. */}

      <Separator />

      {/* Club */}
      <div>
        <Label htmlFor="club" className="mb-1.5 block">
          <Users className="size-3.5" /> Club o Team
          <RequiredMark />
        </Label>
        <Select
          value={formData.club}
          onValueChange={(v) => update("club", v)}
        >
          <SelectTrigger className="w-full" aria-invalid={!!errors.club}>
            <SelectValue placeholder="Selecciona tu club o team" />
          </SelectTrigger>
          <SelectContent className="max-h-72 overflow-y-auto">
            <SelectGroup>
              <SelectLabel className="text-xs font-semibold uppercase text-gray-400">
                Opciones especiales
              </SelectLabel>
              {CLUB_OPCIONES_ESPECIALES.map((c) => (
                <SelectItem key={c} value={c}>
                  {c}
                </SelectItem>
              ))}
            </SelectGroup>
            {/* Grupos SOLO con los clubes que aplican a la disciplina del
                evento (clubesParaDisciplina) — los grupos vacíos se omiten:
                un evento RUNNING no muestra «Ciclismo» y viceversa. */}
            {clubGrupos.map((g) => (
              <Fragment key={g.label}>
                <SelectSeparator />
                <SelectGroup>
                  <SelectLabel className="text-xs font-semibold uppercase text-gray-400">
                    {g.label}
                  </SelectLabel>
                  {g.items.map((c) => (
                    <SelectItem key={c.nombre} value={c.nombre}>
                      {c.nombre}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </Fragment>
            ))}
          </SelectContent>
        </Select>
        <FieldError message={errors.club} />

        {showClubOtro && (
          <div className="mt-3">
            <Label htmlFor="clubOtro" className="mb-1.5 block">
              <Pencil className="size-3.5" /> Especifica el nombre del club
              {clubOtroObligatorio && <RequiredMark />}
            </Label>
            <Input
              id="clubOtro"
              value={formData.clubOtro}
              onChange={(e) => update("clubOtro", e.target.value)}
              placeholder="Nombre del club o team"
              aria-invalid={!!errors.clubOtro}
            />
            {clubOtroObligatorio ? (
              <FieldError message={errors.clubOtro} />
            ) : (
              <p className="mt-1 text-[11px] text-gray-500">
                Opcional — escribe el nombre y se guardará en tu inscripción.
              </p>
            )}
          </div>
        )}
      </div>

      <Separator />

      {/* Categoría: dupla = se ELIGE del listado de duplas · individual = automática */}
      <div>
        <div className="mb-3">
          <h3 className="flex items-center gap-2 text-sm font-bold text-gray-900">
            <Trophy className="size-4 text-red-600" />{" "}
            {duplaMode ? "Categoría de la dupla" : "Tu categoría"}
          </h3>
          <p className="text-xs text-gray-500">
            {duplaMode
              ? "Elige la categoría para 2 integrantes — solo se listan las categorías de dupla/pareja del evento (ej. Dupla Mixta, Dupla Familiar)."
              : alternativasCategoria.length > 0
              ? "Tu categoría principal se asigna por tu fecha de nacimiento y género. Abajo tienes otras categorías compatibles que puedes elegir si aplican a ti."
              : "Se asigna automáticamente según tu fecha de nacimiento y género — no necesitas elegirla."}
          </p>
        </div>

        {/* ── Persona con discapacidad (Task B) ──
            Solo cuando la distancia elegida tiene la categoría habilitada.
            En modo dupla no se muestra: la dupla compite por categoría
            compartida y el servidor la resuelve por nombre. */}
        {discapacidadAvailable && !duplaMode && (
          <label className="mb-4 flex cursor-pointer items-start gap-3 rounded-xl border-2 p-4 transition-colors bg-white hover:border-purple-300 border-purple-200 ring-1 ring-purple-100">
            <Checkbox
              checked={formData.discapacidad}
              onCheckedChange={(checked) => update("discapacidad", !!checked)}
              aria-label={DISCAPACIDAD_LABEL}
              className="mt-0.5 border-purple-400 data-[state=checked]:bg-purple-600"
            />
            <span className="min-w-0">
              <span className="flex items-center gap-1.5 text-sm font-semibold text-gray-900">
                <Accessibility className="size-4 text-purple-600" />
                {DISCAPACIDAD_LABEL}
              </span>
              <span className="mt-0.5 block text-xs text-gray-500">
                Compite en la categoría <strong>Discapacidad</strong> de esta
                distancia. Tu fecha de nacimiento y tu edad se conservan tal
                cual en tu ficha; solo cambia la categoría.
              </span>
            </span>
          </label>
        )}

        {/* ── DUPLA: la categoría SE ELIGE — solo categorías de dupla/pareja.
            Nunca se ofrecen categorías individuales a una dupla. ── */}
        {duplaMode &&
          (categoryPool.length === 0 ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-6 text-center">
              <AlertCircle className="mx-auto size-6 text-amber-500" />
              <p className="mt-2 text-sm font-semibold text-amber-800">
                Este evento no tiene categorías de dupla configuradas
              </p>
              <p className="mt-1 text-xs text-amber-700">
                El organizador debe crear categorías de dupla (ej. “Dupla Mixta”,
                “Dupla Familiar”) para inscribir 2 integrantes. Las categorías
                individuales nunca se asignan a una dupla.
              </p>
            </div>
          ) : (
            <div className="mb-4">
              <div className="mb-3 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2.5 text-xs text-blue-800">
                <p className="font-semibold">
                  Modalidad dupla — la categoría es COMPARTIDA y se ELIGE aquí
                </p>
                <p className="mt-0.5 leading-relaxed">
                  {calculatedAge !== null
                    ? `Edad del titular: ${edadTexto(calculatedAge)}${
                        partnerAge !== null
                          ? ` · edad del integrante 2: ${edadTexto(partnerAge)}`
                          : " · falta la fecha del integrante 2 en el Paso 1"
                      }. `
                    : ""}
                  Precio por persona — se cobra 2× en el Paso 3.
                </p>
              </div>
              <RadioGroup
                value={formData.categoryId}
                onValueChange={(v) => update("categoryId", v)}
                className="grid gap-3 sm:grid-cols-2"
              >
                {categoryPool.map((c) => {
                  const isSelected = formData.categoryId === c.id;
                  return (
                    <label
                      key={c.id}
                      htmlFor={`dupla-cat-${c.id}`}
                      className={`flex cursor-pointer items-start justify-between gap-3 rounded-xl border p-4 transition-all ${
                        isSelected
                          ? "border-red-500 bg-red-50/60 ring-2 ring-red-100"
                          : "border-gray-200 bg-white hover:border-gray-300"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <RadioGroupItem
                            value={c.id}
                            id={`dupla-cat-${c.id}`}
                            className="mt-0.5"
                          />
                          <span className="font-semibold text-gray-900">
                            {c.name}
                          </span>
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 pl-6 text-xs text-gray-500">
                          <span className="flex items-center gap-1">
                            <User className="size-3" />
                            {c.gender === "M"
                              ? "Varones"
                              : c.gender === "F"
                              ? "Damas"
                              : "Mixto"}
                          </span>
                          <span className="flex items-center gap-1">
                            <Calendar className="size-3" />
                            {c.minAge}
                            {c.maxAge && c.maxAge < 100 ? `–${c.maxAge}` : "+"}{" "}
                            años
                          </span>
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-base font-bold text-red-600">
                          {currency === "EUR" ? "€" : "$"}
                          {c.price.toFixed(2)}
                        </p>
                        <p className="text-[10px] uppercase text-gray-400">
                          {currency}
                        </p>
                      </div>
                    </label>
                  );
                })}
              </RadioGroup>
            </div>
          ))}

        {!duplaMode && (calculatedAge === null ? (
          <div className="rounded-xl border border-dashed border-gray-300 bg-gray-50 px-4 py-8 text-center">
            <Info className="mx-auto size-6 text-gray-400" />
            <p className="mt-2 text-sm font-medium text-gray-600">
              Completa tu fecha de nacimiento y género en el Paso 1
            </p>
            <p className="text-xs text-gray-400">
              La categoría se calculará automáticamente con tu edad.
            </p>
          </div>
        ) : !selectedCategory ? (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-6 text-center">
            <AlertCircle className="mx-auto size-6 text-red-500" />
            <p className="mt-2 text-sm font-semibold text-red-700">
              No hay categoría disponible para {edadTexto(calculatedAge)}
              {formData.genero === "F" ? " (Femenino)" : formData.genero === "M" ? " (Masculino)" : ""}
            </p>
            <p className="mt-1 text-xs text-red-500">
              Verifica tu fecha de nacimiento o contacta al organizador del evento.
            </p>
          </div>
        ) : (
          <div className="rounded-xl border-2 border-red-500 bg-red-50/60 p-4 ring-2 ring-red-100">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-lg font-bold text-gray-900">
                    {selectedCategory.name}
                  </span>
                  <Badge
                    className={
                      esEleccionManual
                        ? "bg-blue-600 text-[10px] text-white hover:bg-blue-600"
                        : "bg-red-600 text-[10px] text-white hover:bg-red-600"
                    }
                  >
                    {esEleccionManual
                      ? "Elegida por ti"
                      : "Asignada automáticamente"}
                  </Badge>
                  {isDiscapacidadCategory && (
                    <Badge className="bg-purple-600 text-[10px] text-white hover:bg-purple-600">
                      <Accessibility className="mr-1 size-3" /> Discapacidad
                    </Badge>
                  )}
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-gray-500">
                  <span className="flex items-center gap-1">
                    <User className="size-3" />
                    {selectedCategory.gender === "M"
                      ? "Varones"
                      : selectedCategory.gender === "F"
                      ? "Damas"
                      : "Mixto"}
                  </span>
                  <span className="flex items-center gap-1">
                    <Calendar className="size-3" />
                    {isDiscapacidadCategory ? (
                      "Todas las edades (fecha de nacimiento real)"
                    ) : (
                      <>
                        {selectedCategory.minAge}
                        {selectedCategory.maxAge && selectedCategory.maxAge < 100
                          ? `–${selectedCategory.maxAge}`
                          : "+"}{" "}
                        años
                      </>
                    )}
                  </span>
                </div>
                <p className="mt-2 flex items-center gap-1 text-[11px] text-gray-400">
                  <Lock className="size-3" />
                  {isDiscapacidadCategory
                    ? `Categoría Discapacidad de ${selectedDistance?.label || "esta distancia"} · tu edad real: ${edadTexto(calculatedAge)}`
                    : esEleccionManual
                    ? `Alternativa elegida por ti · tu categoría por edad sigue siendo ${categoriaSugerida?.name || "—"}`
                    : `Calculada con tu edad de competencia: ${edadTexto(calculatedAge)}`}
                </p>
              </div>
              <div className="shrink-0 text-right">
                <p className="text-lg font-bold text-red-600">
                  {currency === "EUR" ? "€" : "$"}
                  {selectedCategory.price.toFixed(2)}
                </p>
                <p className="text-[10px] uppercase text-gray-400">
                  {currency}
                </p>
              </div>
            </div>
          </div>
        ))}

        {/* ── Otras categorías disponibles para ti (MTB/Ciclismo) ──
            Alternativas compatibles con la edad y el sexo ACTUALES: el
            corredor elige una de ellas o vuelve a su categoría por edad.
            No bloquea el envío ni pisa datos: la selección cae en el MISMO
            campo categoryId que se guarda en BD/Turso y leen los reportes
            de cronometraje (ChuckScore / RACE RESULT 14). Recreativo solo
            25+ · 100 kg solo varones · E-bike SOLO masculino · Organismos
            de Seguridad varones y damas. */}
        {!duplaMode &&
          !formData.discapacidad &&
          alternativasCategoria.length > 0 &&
          selectedCategory &&
          categoriaSugerida && (
            <div className="mt-4 rounded-xl border border-blue-200 bg-blue-50 p-4">
              <p className="flex items-center gap-2 text-sm font-bold text-blue-900">
                <Info className="size-4 text-blue-600" />
                Otras categorías disponibles para ti
              </p>
              <p className="mt-1 text-xs leading-relaxed text-blue-700">
                Tu categoría por edad es{" "}
                <strong>{categoriaSugerida.name}</strong>. También puedes
                inscribirte en estas categorías si aplican a ti — la eliges
                tú, tu fecha de nacimiento y edad se conservan tal cual.
              </p>
              <RadioGroup
                value={formData.categoryId}
                onValueChange={(v) => update("categoryId", v)}
                className="mt-3 grid gap-2"
              >
                {esEleccionManual && (
                  <label
                    htmlFor={`alt-cat-${categoriaSugerida.id}`}
                    className={`flex cursor-pointer items-center gap-3 rounded-lg border p-3 text-sm transition-colors ${
                      formData.categoryId === categoriaSugerida.id
                        ? "border-red-400 bg-white ring-1 ring-red-200"
                        : "border-blue-200 bg-white hover:border-blue-300"
                    }`}
                  >
                    <RadioGroupItem
                      value={categoriaSugerida.id}
                      id={`alt-cat-${categoriaSugerida.id}`}
                      className="size-4"
                    />
                    <span className="min-w-0 flex-1 font-semibold text-gray-900">
                      Volver a mi categoría por edad —{" "}
                      {categoriaSugerida.name}
                    </span>
                  </label>
                )}
                {alternativasCategoria.map((c) => {
                  const tipo = tipoCategoriaEspecialMTB(c.name);
                  const isSelected = formData.categoryId === c.id;
                  return (
                    <label
                      key={c.id}
                      htmlFor={`alt-cat-${c.id}`}
                      className={`flex cursor-pointer items-center gap-3 rounded-lg border p-3 transition-colors ${
                        isSelected
                          ? "border-red-400 bg-white ring-1 ring-red-200"
                          : "border-blue-200 bg-white hover:border-blue-300"
                      }`}
                    >
                      <RadioGroupItem
                        value={c.id}
                        id={`alt-cat-${c.id}`}
                        className="size-4"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold text-gray-900">
                          {c.name}
                        </span>
                        {tipo && (
                          <span className="mt-0.5 block text-[11px] text-blue-600">
                            {notaAlternativaMTB(tipo, c.minAge, c.maxAge, c.gender)}
                          </span>
                        )}
                      </span>
                      <span className="shrink-0 text-sm font-bold text-red-600">
                        {currency === "EUR" ? "€" : "$"}
                        {c.price.toFixed(2)}
                      </span>
                    </label>
                  );
                })}
              </RadioGroup>
            </div>
          )}
        <FieldError message={errors.categoryId} />
      </div>

      <Separator />

      {/* ── Prenda ÚNICA del kit (Módulo 6): franela O maillot/jersey, nunca
          ambos. Opcional muestra «No deseo ($0)» antes de las tallas y el
          precio por prenda se suma solo con talla elegida — titular e
          integrante 2 de la dupla cobran cada uno su prenda. ── */}
      {showGarmentSection && (
        <div>
          <div className="mb-3 flex items-center gap-2">
            <div
              className={`flex size-8 items-center justify-center rounded-lg ${
                garmentIsMaillot
                  ? "bg-indigo-50 text-indigo-600"
                  : "bg-red-50 text-red-600"
              }`}
            >
              <Shirt className="size-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-gray-900">
                {garmentIsMaillot
                  ? "Talla de Maillot / Jersey (Ajuste FIT)"
                  : "Talla de franela"}
              </h3>
              <p className="text-xs text-gray-500">{garmentHint}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <ShirtSizeButtons
              value={formData.shirtSize}
              onChange={(v) => update("shirtSize", v)}
              optional={garmentOptional}
              idPrefix="shirt"
              sizes={eventShirtSizes}
              accent={garmentIsMaillot ? "indigo" : "red"}
            />
            {garmentIsMaillot && <JerseyGuideDialog />}
          </div>
          <FieldError message={errors.shirtSize} />

          {/* ── AVISO DE POLÍTICA DE TALLAS (visible siempre bajo el selector):
              texto exacto solicitado por la organización — la talla es
              REFERENCIAL, no garantiza disponibilidad y NO admite cambios en
              la entrega de kits; aplica a franela y maillot/jersey por igual. */}
          <AvisoPoliticaTallas esMaillot={garmentIsMaillot} />

          {/* ── DUPLA: la misma prenda para el integrante 2 (cobro propio) ── */}
          {duplaMode && (
            <div
              className={`mt-5 rounded-lg border p-4 ${
                garmentIsMaillot
                  ? "border-indigo-200 bg-indigo-50/40"
                  : "border-red-200 bg-red-50/40"
              }`}
            >
              <p className="mb-3 text-sm font-bold text-gray-900">
                <Shirt
                  className={`mr-1.5 inline size-4 ${
                    garmentIsMaillot ? "text-indigo-600" : "text-red-600"
                  }`}
                />
                {garmentIsMaillot
                  ? "Talla de maillot del integrante 2"
                  : "Talla de franela del integrante 2"}
              </p>
              <ShirtSizeButtons
                value={formData.partnerShirtSize}
                onChange={(v) => update("partnerShirtSize", v)}
                optional={garmentOptional}
                idPrefix="pshirt"
                sizes={eventShirtSizes}
                accent={garmentIsMaillot ? "indigo" : "red"}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Aviso de política de tallas y entrega de kits (texto EXACTO de la
 * organización, verbatim). Nota visible bajo el selector de talla del
 * formulario de inscripción: la talla es referencial, no garantiza
 * disponibilidad ni admite cambios durante la entrega de kits.
 */
export const AVISO_POLITICA_TALLAS =
  "La selección de talla en el formulario es referencial y no garantiza disponibilidad ni admite cambios bajo ninguna circunstancia durante la entrega de kits. La producción se estima con base en históricos y demanda proyectada; los retiros tardíos quedan sujetos al inventario restante en mesa.";

function AvisoPoliticaTallas({ esMaillot }: { esMaillot?: boolean }) {
  return (
    <div
      role="note"
      aria-label="Política de tallas y entrega de kits"
      className={`mt-3 flex items-start gap-2 rounded-lg border p-3 ${
        esMaillot
          ? "border-indigo-200 bg-indigo-50/70"
          : "border-amber-300 bg-amber-50"
      }`}
    >
      <Info
        className={`mt-0.5 size-4 shrink-0 ${
          esMaillot ? "text-indigo-600" : "text-amber-600"
        }`}
      />
      <p
        className={`text-xs leading-relaxed ${
          esMaillot ? "text-indigo-900" : "text-amber-900"
        }`}
      >
        <span className="font-bold">
          {esMaillot ? "Política de tallas del maillot/jersey: " : "Política de tallas de la franela: "}
        </span>
        {AVISO_POLITICA_TALLAS}
      </p>
    </div>
  );
}

/**
 * Botones de talla de la prenda ÚNICA del kit (Módulo 6): las opciones son
 * SIEMPRE las tallas habilitadas del EVENTO (shirtSizeOptionsForEvent) — con
 * configuración explícita solo se muestran esas (catálogo por evento) y los
 * eventos legados sin configuración reciben el fallback clásico (franela
 * XS–XXL con su medida, maillot/jersey XS–3XL) — nunca falla. Cuando la
 * prenda es OPCIONAL en el módulo 6 · Configuración del kit, ANTES de las
 * tallas aparece el botón “No deseo ($0)” (seleccionado por defecto): solo
 * se suma el precio por prenda si el corredor elige una talla — válido para
 * titular e integrante 2 de la dupla.
 */
function ShirtSizeButtons({
  value,
  onChange,
  optional,
  idPrefix,
  sizes,
  accent = "red",
}: {
  value: string;
  onChange: (v: string) => void;
  optional: boolean;
  idPrefix: string;
  /** Opciones de talla habilitadas del evento (valor + texto pequeño) */
  sizes: ShirtSizeOption[];
  /** Color del acento de selección: franela=red · maillot/jersey=indigo */
  accent?: "red" | "indigo";
}) {
  const gridCls =
    sizes.length + (optional ? 1 : 0) > 7
      ? "grid-cols-4 sm:grid-cols-8"
      : "grid-cols-3 sm:grid-cols-7";
  const selCls =
    accent === "indigo"
      ? "border-indigo-500 bg-indigo-50 ring-2 ring-indigo-100"
      : "border-red-500 bg-red-50 ring-2 ring-red-100";
  return (
    <RadioGroup
      value={value || (optional ? "NONE" : "")}
      onValueChange={(v) => onChange(v === "NONE" ? "" : v)}
      className={`grid gap-2 ${gridCls}`}
    >
      {optional && (
        <label
          htmlFor={`${idPrefix}-none`}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-lg border p-2 text-center transition-all ${
            (value || "NONE") === "NONE"
              ? "border-red-500 bg-red-50 ring-2 ring-red-100"
              : "border-gray-200 bg-white hover:border-gray-300"
          }`}
        >
          <RadioGroupItem value="NONE" id={`${idPrefix}-none`} className="sr-only" />
          <span className="text-xs font-bold text-gray-900">No deseo</span>
          <span className="text-[10px] font-semibold text-emerald-600">$0</span>
        </label>
      )}
      {sizes.map((t) => {
        const isSelected = value === t.value;
        return (
          <label
            key={t.value}
            htmlFor={`${idPrefix}-${t.value}`}
            className={`flex cursor-pointer flex-col items-center justify-center rounded-lg border p-2 text-center transition-all ${
              isSelected
                ? selCls
                : "border-gray-200 bg-white hover:border-gray-300"
            }`}
          >
            <RadioGroupItem
              value={t.value}
              id={`${idPrefix}-${t.value}`}
              className="sr-only"
            />
            <span className="text-sm font-bold text-gray-900">{t.label}</span>
            {t.sub && (
              <span className="text-[10px] text-gray-400">{t.sub}</span>
            )}
          </label>
        );
      })}
    </RadioGroup>
  );
}

/** Botón + modal con la guía ilustrada de tallas del Jersey (Ajuste FIT) */
function JerseyGuideDialog() {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="border-indigo-200 text-indigo-700 hover:bg-indigo-50"
        onClick={() => setOpen(true)}
      >
        <Shirt className="size-4" />
        Ver guía de tallas
      </Button>
      <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Shirt className="size-5 text-red-500" />
            Guía de Tallas — Jersey / Maillot (Ajuste FIT)
          </DialogTitle>
          <DialogDescription>
            Mide tu pecho y el largo de talle y compara con las tablas para
            Hombre y Mujer (XS a 3XL).
          </DialogDescription>
        </DialogHeader>
        <JerseySizeGuide compact />
      </DialogContent>
    </Dialog>
  );
}

// ============================================================
// Paso 3: Pago (cuentas del evento + método + referencia + comprobante + BCV)
// ============================================================

interface Step3Props {
  formData: RegFormData;
  errors: Partial<Record<keyof RegFormData | "waiverAccepted" | "reglamentoAccepted", string>>;
  /** Limpia/actualiza errores (al marcar la casilla el banner rojo desaparece) */
  setErrors: React.Dispatch<
    React.SetStateAction<Partial<Record<keyof RegFormData | "waiverAccepted" | "reglamentoAccepted", string>>>
  >;
  update: <K extends keyof RegFormData>(field: K, value: RegFormData[K]) => void;
  event: RegEvent;
  bcvRate: number | null;
  bcvSource: string | null;
  rateLoading: boolean;
  totalUSD: number;
  totalBs: number | null;
  /** Divisa del monto ('USD' | 'EUR' | 'COP') */
  currency: "USD" | "EUR" | "COP";
  selectedPaymentMethod: MetodoPago | null;
  /** Métodos/pasarelas habilitados PARA ESTE evento (selección manual) */
  metodosDisponibles: MetodoPago[];
  visibleAccounts: PaymentAccount[];
  waiverAccepted: boolean;
  setWaiverAccepted: (v: boolean) => void;
  /** Aceptación OBLIGATORIA del Reglamento General de Competencia del evento */
  reglamentoAccepted: boolean;
  setReglamentoAccepted: (v: boolean) => void;
  /** Modalidad dupla: cobro por persona, pago único para el par */
  duplaMode: boolean;
  /** Precio por persona (categoría/distancia) para el desglose */
  perPersonBase: number;
}

/**
 * Selector BUSCABLE/FILTRABLE del banco emisor (Pago Móvil): busca por nombre
 * O por código interbancario (ej. "Banesco" o "0134"). Guarda
 * "0134 - Banesco" en formData.paymentBank.
 */
function BancoEmisorSelector({
  value,
  onChange,
  invalid,
}: {
  value: string;
  onChange: (v: string) => void;
  invalid: boolean;
}) {
  const [open, setOpen] = useState(false);
  const selected = BANCOS_VENEZUELA.find(
    (b) => `${b.codigo} - ${b.nombre}` === value
  );
  const isOtro = !!value && !selected;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-invalid={invalid}
          className={`flex h-9 w-full items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm transition-[color,box-shadow] ${
            invalid
              ? "border-red-500 ring-2 ring-red-100"
              : "border-gray-200 bg-white"
          } ${value ? "text-gray-900" : "text-gray-400"}`}
        >
          <span className="truncate text-left">
            {value || "Busca por nombre o código (ej. Banesco, 0134)…"}
          </span>
          <ChevronRight className="size-4 shrink-0 rotate-90 text-gray-400" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        className="w-[min(420px,var(--radix-popover-trigger-width))] p-0"
        align="start"
      >
        <Command>
          <CommandInput placeholder="Banco emisor — nombre o código…" />
          <CommandList className="max-h-64">
            <CommandEmpty>Sin coincidencias.</CommandEmpty>
            <CommandGroup>
              {BANCOS_VENEZUELA.map((b) => {
                const bankValue = `${b.codigo} - ${b.nombre}`;
                return (
                  <CommandItem
                    key={b.codigo}
                    value={`${b.nombre} ${b.codigo}`}
                    onSelect={() => {
                      onChange(bankValue);
                      setOpen(false);
                    }}
                    className="cursor-pointer"
                  >
                    <Check
                      className={`mr-2 size-4 ${
                        value === bankValue ? "opacity-100" : "opacity-0"
                      }`}
                    />
                    <span className="font-mono text-xs text-gray-500">
                      {b.codigo}
                    </span>
                    <span className="font-medium">{b.nombre}</span>
                  </CommandItem>
                );
              })}
              <CommandItem
                value="otro banco"
                onSelect={() => {
                  onChange("Otro banco");
                  setOpen(false);
                }}
                className="cursor-pointer"
              >
                <Check
                  className={`mr-2 size-4 ${
                    isOtro ? "opacity-100" : "opacity-0"
                  }`}
                />
                Otro banco (no listado)
              </CommandItem>
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/**
 * Selector BUSCABLE del banco de ORIGEN para Zelle y Depósito en Divisas:
 * lista práctica de los bancos de EE. UU. más frecuentes + «Otro
 * (especificar)», que despliega un campo libre para cualquier banco no
 * listado (incluye bancos de otros países). Guarda el nombre del banco en
 * formData.paymentBank (misma columna que el Pago Móvil).
 */
function BancoOrigenSelector({
  value,
  onChange,
  invalid,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  invalid: boolean;
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const isListed = BANCOS_USA.includes(value);
  // Modo "Otro": se activa al elegir el ítem especial y también si el valor
  // actual es un nombre libre (ej. banco extranjero escrito a mano).
  const [otroPicked, setOtroPicked] = useState(false);
  const showOtroInput =
    otroPicked || (!!value.trim() && !isListed);
  return (
    <div>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            role="combobox"
            aria-expanded={open}
            aria-invalid={invalid}
            className={`flex h-9 w-full items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm transition-[color,box-shadow] ${
              invalid
                ? "border-red-500 ring-2 ring-red-100"
                : "border-gray-200 bg-white"
            } ${value ? "text-gray-900" : "text-gray-400"}`}
          >
            <span className="truncate text-left">
              {value ||
                placeholder ||
                "Busca tu banco (ej. Chase, Bank of America)…"}
            </span>
            <ChevronRight className="size-4 shrink-0 rotate-90 text-gray-400" />
          </button>
        </PopoverTrigger>
        <PopoverContent
          className="w-[min(420px,var(--radix-popover-trigger-width))] p-0"
          align="start"
        >
          <Command>
            <CommandInput placeholder="Banco de origen — nombre…" />
            <CommandList className="max-h-64">
              <CommandEmpty>Sin coincidencias.</CommandEmpty>
              <CommandGroup>
                {BANCOS_USA.map((nombre) => (
                  <CommandItem
                    key={nombre}
                    value={nombre}
                    onSelect={() => {
                      onChange(nombre);
                      setOtroPicked(false);
                      setOpen(false);
                    }}
                    className="cursor-pointer"
                  >
                    <Check
                      className={`mr-2 size-4 ${
                        value === nombre ? "opacity-100" : "opacity-0"
                      }`}
                    />
                    <span className="font-medium">{nombre}</span>
                  </CommandItem>
                ))}
                <CommandItem
                  value="otro banco especificar"
                  onSelect={() => {
                    onChange("");
                    setOtroPicked(true);
                    setOpen(false);
                  }}
                  className="cursor-pointer"
                >
                  <Check
                    className={`mr-2 size-4 ${
                      showOtroInput ? "opacity-100" : "opacity-0"
                    }`}
                  />
                  Otro (especificar)
                </CommandItem>
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {showOtroInput && (
        <Input
          className="mt-2"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Escribe el nombre del banco (ej. Banco Popular, República Dominicana)…"
          aria-invalid={invalid}
        />
      )}
    </div>
  );
}

function renderStep3({
  formData,
  errors,
  setErrors,
  update,
  event,
  bcvRate,
  bcvSource,
  rateLoading,
  totalUSD,
  totalBs,
  currency,
  selectedPaymentMethod,
  metodosDisponibles,
  visibleAccounts,
  waiverAccepted,
  setWaiverAccepted,
  reglamentoAccepted,
  setReglamentoAccepted,
  duplaMode,
  perPersonBase,
}: Step3Props) {
  const sym = currency === "EUR" ? "€" : "$";
  return (
    <div className="space-y-6">
      {/* Monto congelado */}
      <div className="rounded-xl border border-red-200 bg-red-50/70 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-red-600">
              {duplaMode
                ? "Monto total de la dupla (2 integrantes)"
                : "Monto total a pagar"}
            </p>
            <p className="text-2xl font-bold text-gray-900">
              {sym}
              {totalUSD.toFixed(2)}
              {totalBs !== null && (
                <span className="ml-2 text-base font-semibold text-gray-600">
                  / Bs.{" "}
                  {totalBs.toLocaleString("es-VE", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </span>
              )}
            </p>
            {duplaMode && (
              <p className="mt-1 text-xs leading-relaxed text-gray-500">
                COBRO POR PERSONA: {sym}
                {perPersonBase.toFixed(2)} × 2 integrantes — cada uno con su
                propio dorsal. UN solo pago (método, referencia y comprobante)
                para el par.
              </p>
            )}
          </div>
          <div className="text-right">
            {rateLoading ? (
              <p className="flex items-center gap-1 text-sm text-gray-500">
                <VbrLoader className="size-3.5" /> Cargando tasa BCV…
              </p>
            ) : bcvRate !== null ? (
              <>
                <p className="flex items-center gap-1 text-xs font-semibold text-red-700">
                  <Lock className="size-3" /> Tasa BCV bloqueada
                </p>
                <p className="text-sm font-bold text-gray-900">
                  Bs. {bcvRate.toLocaleString("es-VE", { maximumFractionDigits: 2 })} /{" "}
                  {currency === "EUR" ? "EUR" : currency === "COP" ? "COP" : "USD"}
                </p>
              </>
            ) : (
              <p className="text-sm text-gray-500">Tasa BCV no disponible</p>
            )}
            {bcvSource && (
              <p className="text-[10px] text-gray-400">{bcvSource}</p>
            )}
          </div>
        </div>
        <p className="mt-2 text-[11px] leading-relaxed text-gray-500">
          El monto y la tasa quedan congelados con tu inscripción — aunque la
          tasa BCV cambie después, tu pago ya está fijado.
        </p>
      </div>

      {/* ── 1 · DATOS BANCARIOS DEL EVENTO — bloque SOLO INFORMATIVO ──
          Diferenciado a propósito de «Método de pago» (paso interactivo):
          fondo crema suave, tarjetas NEUTRAS sin hover ni anillos rojos —
          NADA aquí se selecciona; el participante solo copia los datos para
          pagar. Cuando elige método abajo, la cuenta correspondiente se
          resalta y las demás se OCULTAN. */}
      <div className="rounded-xl border border-amber-100 bg-amber-50/70 p-4">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div className="flex size-8 items-center justify-center rounded-lg bg-amber-100 text-amber-700">
            <Landmark className="size-4" />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-bold text-gray-900">
              1. Datos bancarios del evento{" "}
              <span className="font-semibold text-gray-600">
                (Realiza tu pago aquí)
              </span>
            </h3>
            <p className="text-xs text-gray-500">
              {selectedPaymentMethod
                ? `Cuenta para pagar con ${selectedPaymentMethod.label}:`
                : "Copia estos datos y realiza tu pago — después selecciona tu método de pago en el paso 2."}
            </p>
          </div>
          <Badge
            variant="outline"
            className="shrink-0 border-amber-200 bg-white text-[10px] font-semibold text-amber-700"
          >
            <Info className="mr-1 size-3" /> Solo información
          </Badge>
        </div>

        {visibleAccounts.length > 0 ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {visibleAccounts.map((acc, idx) => {
              const isHighlighted =
                selectedPaymentMethod && acc.method === selectedPaymentMethod.id;
              return (
                <div
                  key={`acc-${idx}`}
                  className={`rounded-lg border p-3 ${
                    isHighlighted
                      ? "border-red-300 bg-white ring-1 ring-red-100"
                      : "border-gray-200 bg-white"
                  }`}
                >
                  <div className="mb-1.5 flex items-center gap-1.5">
                    {(() => {
                      const Icon = PAYMENT_ICONS[acc.method] || CreditCard;
                      return <Icon className="size-4 text-gray-500" />;
                    })()}
                    <span className="text-sm font-bold text-gray-900">
                      {accountLabel(acc)}
                    </span>
                    {isHighlighted && (
                      <Badge className="ml-auto bg-red-600 text-[10px] text-white hover:bg-red-600">
                        Tu método
                      </Badge>
                    )}
                  </div>
                  <ul className="space-y-0.5">
                    {accountLines(acc).map((line, i) => (
                      <li
                        key={i}
                        className="break-all text-xs leading-relaxed text-gray-600"
                      >
                        {line}
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-white px-3 py-2.5 text-xs text-amber-800">
            <Info className="mt-0.5 size-3.5 shrink-0" />
            <p className="leading-relaxed">
              El organizador aún no ha cargado las cuentas de pago para este
              evento. Realiza tu pago por el canal habitual del evento y coloca
              tu referencia abajo.
            </p>
          </div>
        )}
        <p className="mt-3 flex items-start gap-1.5 text-[11px] leading-relaxed text-gray-500">
          <Info className="mt-0.5 size-3 shrink-0" />
          Esta sección es informativa: aquí NO se selecciona nada. El método de
          pago se elige en el paso 2 — al elegirlo, la cuenta que corresponde
          se resalta automáticamente.
        </p>
      </div>

      <Separator />

      {/* ── 2 · MÉTODO DE PAGO — paso ACCIÓN (interactivo) ── */}
      <div>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div className="flex size-8 items-center justify-center rounded-lg bg-red-50 text-red-600">
            <CreditCard className="size-4" />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-bold text-gray-900">
              2. Selecciona cómo pagaste para registrar tu comprobante
            </h3>
            <p className="text-xs text-gray-500">
              Elige el método que usaste: la opción queda marcada con borde
              rojo y la cuenta correspondiente se resalta arriba.
            </p>
          </div>
          <Badge
            variant="outline"
            className="shrink-0 border-red-200 bg-red-50 text-[10px] font-semibold text-red-700"
          >
            Acción requerida
          </Badge>
        </div>

        <RadioGroup
          value={formData.paymentMethod}
          onValueChange={(v) => {
            update("paymentMethod", v);
            // Cada método tiene su PROPIO selector de banco: al cambiar de
            // método se limpia el banco anterior (un banco venezolano del
            // Pago Móvil no debe colarse en el Zelle y viceversa).
            update("paymentBank", "");
          }}
          className="grid gap-3 sm:grid-cols-2"
        >
          {metodosDisponibles.map((m) => {
            const Icon = PAYMENT_ICONS[m.id] || CreditCard;
            const isSelected = formData.paymentMethod === m.id;
            return (
              <label
                key={m.id}
                htmlFor={`pay-${m.id}`}
                className={`flex cursor-pointer items-start gap-3 rounded-xl border-2 p-3 transition-all ${
                  isSelected
                    ? "border-red-500 bg-red-50/60 ring-2 ring-red-100"
                    : "border-gray-200 bg-white hover:border-gray-300"
                }`}
              >
                <RadioGroupItem
                  value={m.id}
                  id={`pay-${m.id}`}
                  className="mt-0.5"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <Icon className="size-4 text-red-600" />
                    <span className="font-semibold text-gray-900">
                      {m.label}
                    </span>
                    <Badge
                      variant="outline"
                      className="ml-auto border-gray-200 bg-gray-50 text-[10px] text-gray-600"
                    >
                      {m.moneda}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-gray-500">
                    {m.descripcion}
                  </p>
                </div>
              </label>
            );
          })}
        </RadioGroup>
        <FieldError message={errors.paymentMethod} />
      </div>

      {/* Reference + proof (only when a method is selected) */}
      {selectedPaymentMethod && (
        <motion.div
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: "auto" }}
          className="space-y-4 rounded-xl border border-gray-200 bg-gray-50/60 p-4"
        >
          {selectedPaymentMethod.requiereReferencia && (
            <div>
              <Label htmlFor="paymentRef" className="mb-1.5 block">
                <Hash className="size-3.5" />{" "}
                {formData.paymentMethod === "cashea"
                  ? "Código de la operación / referencia de la inicial"
                  : "Número de referencia"}
                <RequiredMark />
              </Label>
              <Input
                id="paymentRef"
                value={formData.paymentRef}
                onChange={(e) => update("paymentRef", e.target.value)}
                placeholder={
                  formData.paymentMethod === "cashea"
                    ? "Ej. CH-0012345 (aparece en el comprobante de la app)"
                    : "Ej. 0012345"
                }
                aria-invalid={!!errors.paymentRef}
              />
              <FieldError message={errors.paymentRef} />
              <p className="mt-1.5 flex items-start gap-1 text-[11px] text-gray-400">
                <Info className="mt-0.5 size-3 shrink-0" />
                {formData.paymentMethod === "cashea"
                  ? "Copia el código que muestra la app de Cashea al confirmar tu inicial — lo usamos para aprobar tu inscripción."
                  : "Cada inscripción necesita su propia referencia de pago — no reutilices una usada antes en este evento."}
              </p>
            </div>
          )}

          {/* BANCO EMISOR (Pago Móvil): desde qué banco pagó el corredor.
              Obligatorio para identificar el pago aunque la referencia
              esté incompleta o se repita. */}
          {formData.paymentMethod === "movil" && (
            <div>
              <Label className="mb-1.5 block">
                <Landmark className="size-3.5" /> Banco emisor (desde donde
                pagaste)
                <RequiredMark />
              </Label>
              <BancoEmisorSelector
                value={formData.paymentBank}
                onChange={(v) => update("paymentBank", v)}
                invalid={!!errors.paymentBank}
              />
              <FieldError message={errors.paymentBank} />
              <p className="mt-1.5 flex items-start gap-1 text-[11px] text-gray-400">
                <Info className="mt-0.5 size-3 shrink-0" />
                Necesitamos saber desde qué banco hiciste el Pago Móvil para
                conciliar tu pago más rápido.
              </p>
            </div>
          )}

          {/* BANCO EMISOR (Transferencia Bancaria Nacional Bs): desde qué
              banco nacional hizo la transferencia el participante. MISMA
              lista buscable de bancos venezolanos del Pago Móvil (nombre o
              código interbancario). Obligatorio: sin el banco emisor la
              conciliación falla aunque la referencia sea correcta. */}
          {formData.paymentMethod === "transferencia" && (
            <div>
              <Label className="mb-1.5 block">
                <Landmark className="size-3.5" /> Banco emisor de la
                transferencia (desde donde transferiste)
                <RequiredMark />
              </Label>
              <BancoEmisorSelector
                value={formData.paymentBank}
                onChange={(v) => update("paymentBank", v)}
                invalid={!!errors.paymentBank}
              />
              <FieldError message={errors.paymentBank} />
              <p className="mt-1.5 flex items-start gap-1 text-[11px] text-gray-400">
                <Info className="mt-0.5 size-3 shrink-0" />
                Indica desde qué banco hiciste la transferencia nacional —
                lo usamos para conciliar tu pago más rápido.
              </p>
            </div>
          )}

          {/* BANCO de ORIGEN (Zelle y Depósito en Divisas): desde qué banco
              envió/depositó el corredor. Con Zelle se muestra la lista
              práctica de bancos de EE. UU. frecuentes + «Otro» con campo
              libre; en Divisas se reporta el banco de origen de forma clara
              (cualquier banco, EE. UU. u otro país). Obligatorio para poder
              conciliar el pago aunque la referencia no se encuentre. */}
          {(formData.paymentMethod === "zelle" ||
            formData.paymentMethod === "divisas") && (
            <div>
              <Label className="mb-1.5 block">
                <Landmark className="size-3.5" />{" "}
                {formData.paymentMethod === "zelle"
                  ? "Banco emisor del Zelle (desde donde enviaste)"
                  : "Banco de origen del depósito (desde donde depositaste)"}
                <RequiredMark />
              </Label>
              <BancoOrigenSelector
                value={formData.paymentBank}
                onChange={(v) => update("paymentBank", v)}
                invalid={!!errors.paymentBank}
                placeholder={
                  formData.paymentMethod === "zelle"
                    ? "Busca tu banco (ej. Chase, Bank of America)…"
                    : "Busca o especifica el banco de origen…"
                }
              />
              <FieldError message={errors.paymentBank} />
              <p className="mt-1.5 flex items-start gap-1 text-[11px] text-gray-400">
                <Info className="mt-0.5 size-3 shrink-0" />
                {formData.paymentMethod === "zelle"
                  ? "Selecciona el banco desde el que enviaste el Zelle — si no está en la lista, usa «Otro (especificar)» y escribe su nombre."
                  : "Indica desde qué banco hiciste el depósito en divisas — si no está en la lista, usa «Otro (especificar)» y escribe su nombre y país (ej. «Banco Popular, República Dominicana»)."}
              </p>
            </div>
          )}

          {selectedPaymentMethod.requiereComprobante && (
            <div>
              <Label className="mb-1.5 block">
                <FileCheckIcon />{" "}
                {formData.paymentMethod === "cashea"
                  ? "Comprobante de la inicial (captura de la app Cashea)"
                  : "Comprobante de pago"}
                <RequiredMark />
              </Label>
              <FileUpload
                value={formData.paymentProof}
                onChange={(b64) => update("paymentProof", b64)}
                accept="image/*,.pdf"
                maxSize={3}
                label={
                  formData.paymentMethod === "cashea"
                    ? "Arrastra o haz clic para subir el comprobante de la operación"
                    : "Arrastra o haz clic para subir el comprobante"
                }
                hint="Se comprime automáticamente en tu dispositivo (máx 3MB)"
              />
              <FieldError message={errors.paymentProof} />
            </div>
          )}

          {!selectedPaymentMethod.requiereReferencia &&
            !selectedPaymentMethod.requiereComprobante && (
              <p className="flex items-center gap-1.5 text-xs text-gray-500">
                <Info className="size-3.5" />
                Este método no requiere referencia ni comprobante adicional.
              </p>
            )}
        </motion.div>
      )}

      {/* AVISO NO REEMBOLSABLE — política de inscripciones */}
      <div className="rounded-xl border-2 border-red-300 bg-red-50 p-4">
        <p className="flex items-start gap-2 text-sm font-bold text-red-800">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          Las inscripciones NO son reembolsables bajo ninguna circunstancia.
        </p>
        <p className="mt-1.5 pl-6 text-xs leading-relaxed text-red-700">
          Al completar esta inscripción aceptas que el pago realizado es
          definitivo y no admite devolución, ni reembolso parcial o total, por
          cambio de planes, ausencia el día del evento, suspensión o cualquier
          otra causa. Revisa bien tu categoría, distancia y datos antes de
          enviar.
        </p>
        {/* Costo de cambios y traspasos — destacado */}
        <div className="mt-3 flex items-start gap-3 rounded-lg border-2 border-red-400 bg-white px-3.5 py-3 shadow-sm">
          <DollarSign className="mt-0.5 size-5 shrink-0 text-red-600" />
          <div className="flex-1">
            <p className="text-sm font-extrabold uppercase tracking-wide text-red-700">
              Cambios y traspasos tienen un costo de 10 $ a la tasa BCV
            </p>
            <ul className="mt-1.5 space-y-0.5 text-xs font-medium leading-relaxed text-red-800">
              <li>• Cambio de categoría — 10 $</li>
              <li>• Cambio de modalidad (individual ↔ dupla) — 10 $</li>
              <li>• Traspaso de cupo a otra persona — 10 $</li>
            </ul>
            <p className="mt-1.5 text-xs text-red-700">
              Se paga antes del evento, al día de la tasa BCV vigente.
            </p>
          </div>
        </div>
      </div>

      {/* Waiver — Liberación de RESPONSABILIDAD (bloque MUY visible y nítido):
          borde rojo grueso con buen contraste, casilla grande (size-6) con
          palomita definida y negrita, y aviso rojo prominente si intentan
          finalizar sin marcarla (el submit también ENFOCA este bloque). */}
      <div
        id="waiver-block"
        className={`rounded-xl border-2 p-4 scroll-mt-28 transition-colors ${
          errors.waiverAccepted
            ? "border-red-500 bg-red-50 ring-4 ring-red-500/15 dark:bg-red-950/40"
            : "border-red-300 bg-red-50/60 dark:border-red-500/70 dark:bg-red-950/30"
        }`}
      >
        <div className="flex items-start gap-3 sm:gap-4">
          <Checkbox
            id="waiver"
            checked={waiverAccepted}
            onCheckedChange={(v) => {
              setWaiverAccepted(v === true);
              // Al marcar, el banner rojo de error desaparece de inmediato
              if (v === true) {
                setErrors((p) => ({ ...p, waiverAccepted: undefined }));
              }
            }}
            aria-invalid={Boolean(errors.waiverAccepted) || undefined}
            className="mt-0.5 size-6 shrink-0 rounded-md border-2 border-red-500 bg-white shadow-sm focus-visible:ring-red-500/40 data-[state=checked]:border-red-600 data-[state=checked]:bg-red-600 dark:bg-gray-900 [&_[data-slot=checkbox-indicator]>svg]:size-4 [&_[data-slot=checkbox-indicator]>svg]:stroke-[3]"
          />
          <div className="flex-1">
            <Label
              htmlFor="waiver"
              className="flex cursor-pointer items-start gap-2 text-sm sm:text-base font-extrabold text-gray-900 leading-snug dark:text-gray-50"
            >
              <ShieldCheck className="mt-0.5 size-5 shrink-0 text-red-600" />
              <span>
                Acepto la{" "}
                <span className="underline decoration-red-400 decoration-2 underline-offset-2">
                  Liberación de Responsabilidad
                </span>{" "}
                del evento
                <RequiredMark />
              </span>
            </Label>
            <p className="mt-1.5 text-xs sm:text-sm text-gray-600 leading-relaxed dark:text-gray-300">
              {esSportCiclismo(event.sportType)
                ? "Declaro que participo voluntariamente, asumo los riesgos asociados al evento —incluidos los riesgos propios del ciclismo/MTB: caídas, colisiones y fallas mecánicas— y eximo a los organizadores de toda responsabilidad derivada de mi participación. Participaré con casco certificado y una bicicleta en buen estado."
                : "Declaro que participo voluntariamente, asumo los riesgos asociados al evento y eximo a los organizadores de toda responsabilidad derivada de mi participación."}
            </p>
          </div>
        </div>
        {errors.waiverAccepted && (
          <div
            className="mt-3 flex items-start gap-2.5 rounded-lg border-2 border-red-500 bg-white px-3 py-2.5 shadow-sm dark:bg-gray-900"
            role="alert"
          >
            <AlertCircle className="mt-0.5 size-5 shrink-0 text-red-600" />
            <div className="text-sm">
              <p className="font-bold text-red-700 dark:text-red-400">
                Falta marcar la casilla de aceptación
              </p>
              <p className="mt-0.5 text-red-600 dark:text-red-300">
                La Liberación de Responsabilidad es obligatoria para
                inscribirte. Márcala arriba para continuar.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* ── REGLAMENTO GENERAL DE COMPETENCIA — cláusula de aceptación
          (check OBLIGATORIO vinculado al evento activo): el participante
          declara haber leído y aceptado el reglamento generado para ESTE
          evento (Artículos 1–12 + ficha técnica + cláusulas propias). La
          inscripción guarda versión+snapshot del documento aceptado para
          auditoría. Enlace al PDF oficial (mismo documento, mismo texto). */}
      <div
        id="reglamento-block"
        className={`rounded-xl border-2 p-4 scroll-mt-28 transition-colors ${
          errors.reglamentoAccepted
            ? "border-red-500 bg-red-50 ring-4 ring-red-500/15 dark:bg-red-950/40"
            : "border-gray-300 bg-gray-50/60 dark:border-gray-500/70 dark:bg-gray-900/40"
        }`}
      >
        <div className="flex items-start gap-3 sm:gap-4">
          <Checkbox
            id="reglamento-accept"
            checked={reglamentoAccepted}
            onCheckedChange={(v) => {
              setReglamentoAccepted(v === true);
              if (v === true) {
                setErrors((p) => ({ ...p, reglamentoAccepted: undefined }));
              }
            }}
            aria-invalid={Boolean(errors.reglamentoAccepted) || undefined}
            className="mt-0.5 size-6 shrink-0 rounded-md border-2 border-gray-500 bg-white shadow-sm focus-visible:ring-gray-500/40 data-[state=checked]:border-gray-700 data-[state=checked]:bg-gray-800 dark:bg-gray-900 [&_[data-slot=checkbox-indicator]>svg]:size-4 [&_[data-slot=checkbox-indicator]>svg]:stroke-[3]"
          />
          <div className="flex-1">
            <Label
              htmlFor="reglamento-accept"
              className="flex cursor-pointer items-start gap-2 text-sm sm:text-base font-extrabold text-gray-900 leading-snug dark:text-gray-50"
            >
              <BookOpen className="mt-0.5 size-5 shrink-0 text-gray-700 dark:text-gray-300" />
              <span>
                Acepto el{" "}
                <span className="underline decoration-gray-400 decoration-2 underline-offset-2">
                  Reglamento General de Competencia
                </span>{" "}
                de este evento
                <RequiredMark />
              </span>
            </Label>
            <p className="mt-1.5 text-xs sm:text-sm text-gray-600 leading-relaxed dark:text-gray-300">
              Declara que leíste el reglamento oficial de {event.title} —{" "}
              {esSportCiclismo(event.sportType)
                ? "sus 13 artículos (incluido el Artículo 13 de casco, equipo obligatorio y conducta en ruta de ciclismo/MTB), la ficha técnica del evento y la cláusula de franelas/maillots"
                : "sus 12 artículos, la ficha técnica del evento y la cláusula de franelas"}{" "}
              (la talla es referencial y no admite cambios en la entrega de
              kits).{" "}
              <a
                href={`/api/events/${encodeURIComponent(event.slug)}/reglamento/pdf`}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-red-600 underline underline-offset-2 hover:text-red-700 dark:text-red-400"
              >
                Ver el reglamento completo (PDF)
              </a>
            </p>
          </div>
        </div>
        {errors.reglamentoAccepted && (
          <div
            className="mt-3 flex items-start gap-2.5 rounded-lg border-2 border-red-500 bg-white px-3 py-2.5 shadow-sm dark:bg-gray-900"
            role="alert"
          >
            <AlertCircle className="mt-0.5 size-5 shrink-0 text-red-600" />
            <div className="text-sm">
              <p className="font-bold text-red-700 dark:text-red-400">
                Falta aceptar el Reglamento General de Competencia
              </p>
              <p className="mt-0.5 text-red-600 dark:text-red-300">
                La aceptación del reglamento es obligatoria para inscribirte.
                Márcala arriba (puedes leerlo completo en el PDF enlazado).
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// Small helper component used inside Step 3 for the file-check label
function FileCheckIcon() {
  return (
    <span className="inline-flex size-3.5 items-center justify-center">
      <Check className="size-3" />
    </span>
  );
}

export default RegistrationWizard;
