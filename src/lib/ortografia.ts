/**
 * Correcciones ortográficas CONOCIDAS en datos de eventos guardados en la
 * BD por el organizador (el panel las persiste tal cual se escriben).
 *
 * Caso detectado en producción (ficha del evento «Media Maratón
 * Internacional de San Sebastián»):
 *   - organizer: "GOBERNACION DEL TACHIRA /VENEZUELABIKEANDRUM, ..." → la
 *     marca de la casa quedó escrita ANDRUM (R en vez de N).
 *   - location: "TACHIRA SANCRISTOBAL" → el nombre de la ciudad quedó
 *     PEGADO y sin tilde.
 *
 * El saneamiento se aplica EN LECTURA (ficha pública, cartelera y
 * documentos generados): la BD no se toca (si el organizador corrige el
 * dato raíz desde el panel, estas reglas quedan inofensivas). Solo
 * reemplazos EXACTOS conocidos — nada genérico que pueda dañar datos
 * legítimos de terceros.
 */

const KNOWN_FIXES: Array<[RegExp, string]> = [
  // La marca de Venezuela Bike and Run escrita con R final por error
  [/venezuelabikeandrum/gi, "VENEZUELABIKEANDRUN"],
  // San Cristóbal pegado y sin tilde → separado y con tilde (solo el caso
  // PEGADO sin tilde: "San Cristóbal" ya bien escrito no matchea)
  [/sancristobal/gi, "SAN CRISTÓBAL"],
];

/** Aplica las correcciones ortográficas conocidas a un texto libre */
export function fixKnownTypos(value: string | null | undefined): string {
  const s = String(value ?? "");
  if (!s) return s;
  let out = s;
  for (const [re, replacement] of KNOWN_FIXES) out = out.replace(re, replacement);
  return out;
}
