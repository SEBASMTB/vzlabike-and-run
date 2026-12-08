"use client";

/**
 * RichInfoEditor — editor de texto enriquecido LIGERO para "Información General".
 *
 * Barra práctica y directa: Negrita, Cursiva, Encabezado de sección (H2),
 * Subsección (H3), Listas y Limpiar formato + botón "Formato automático".
 *
 * - Pegar desde WhatsApp / flyers / PDFs / documentos: se limpia el formato corrido
 *   y se organiza solo en párrafos y líneas separadas, con etiquetas y datos clave
 *   en negrita (misma lógica que la vista pública: src/lib/info-general.ts).
 * - El formato manual (negritas, cursivas, listas, encabezados) siempre se respeta:
 *   el botón automático nunca toca bloques que ya tienen formato propio.
 * - Contenedor estable: barra fija arriba, área editable con scroll propio,
 *   sin menús complejos ni plugins externos (contentEditable nativo).
 */

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  Bold,
  Italic,
  List,
  ListOrdered,
  Heading2,
  Heading3,
  Eraser,
  Sparkles,
} from "lucide-react";
import {
  autoFormatTextToHtml,
  autoFormatHtmlDocument,
  looksLikeHtml,
  sanitizeInfoHtml,
} from "@/lib/info-general";

interface RichInfoEditorProps {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  hint?: string;
  minHeightClass?: string;
}

/** Estilos internos compartidos por el área editable (coinciden con la tarjeta pública). */
const CONTENT_STYLES =
  "[&_p]:my-2.5 [&_p:first-child]:mt-0 [&_p:last-child]:mb-0 [&_ul]:my-2.5 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:my-2.5 [&_ol]:list-decimal [&_ol]:pl-6 [&_li]:my-1 [&_li]:leading-relaxed [&_h2]:my-3 [&_h2]:text-base [&_h2]:font-bold [&_h2]:text-foreground [&_h3]:my-2 [&_h3]:text-sm [&_h3]:font-semibold [&_h3]:text-foreground [&_strong]:font-semibold [&_strong]:text-foreground [&_b]:font-semibold [&_b]:text-foreground [&_em]:italic [&_u]:underline";

export function RichInfoEditor({
  value,
  onChange,
  placeholder,
  hint,
  minHeightClass = "min-h-[160px]",
}: RichInfoEditorProps) {
  const editorRef = useRef<HTMLDivElement>(null);
  const lastHtmlRef = useRef<string>("");
  const [isEmpty, setIsEmpty] = useState(!value?.trim());

  // Carga / recarga externa del valor (form al montar, evento cargado por id).
  // Texto plano heredado se moderniza con el formato automático al entrar al editor.
  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    if (value === lastHtmlRef.current) return;
    const initial = value?.trim()
      ? looksLikeHtml(value)
        ? sanitizeInfoHtml(value)
        : autoFormatTextToHtml(value)
      : "";
    el.innerHTML = initial;
    lastHtmlRef.current = initial;
    setIsEmpty(!el.textContent?.trim());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const emit = () => {
    const el = editorRef.current;
    if (!el) return;
    const html = sanitizeInfoHtml(el.innerHTML);
    lastHtmlRef.current = html;
    setIsEmpty(!el.textContent?.trim());
    onChange(html);
  };

  const exec = (command: string, arg?: string) => {
    editorRef.current?.focus();
    document.execCommand("styleWithCSS", false, "false");
    document.execCommand(command, false, arg);
    emit();
  };

  // Pegado inteligente: texto plano → limpio, en párrafos, con resaltes.
  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    const text = e.clipboardData.getData("text/plain");
    if (!text) return;
    const html = autoFormatTextToHtml(text);
    editorRef.current?.focus();
    document.execCommand("insertHTML", false, html);
    emit();
  };

  const applyAutoFormat = () => {
    const el = editorRef.current;
    if (!el) return;
    const formatted = autoFormatHtmlDocument(el.innerHTML);
    el.innerHTML = formatted;
    lastHtmlRef.current = formatted;
    setIsEmpty(!el.textContent?.trim());
    onChange(formatted);
  };

  const clearFormatting = () => exec("removeFormat");

  const TOOLS: Array<{
    label: string;
    title: string;
    icon: ReactNode;
    run: () => void;
  }> = [
    { label: "N", title: "Negrita (Ctrl+B)", icon: <Bold className="size-3.5" />, run: () => exec("bold") },
    { label: "I", title: "Cursiva (Ctrl+I)", icon: <Italic className="size-3.5" />, run: () => exec("italic") },
    { label: "H2", title: "Encabezado de sección", icon: <Heading2 className="size-3.5" />, run: () => exec("formatBlock", "<h2>") },
    { label: "H3", title: "Subsección", icon: <Heading3 className="size-3.5" />, run: () => exec("formatBlock", "<h3>") },
    { label: "•", title: "Lista con viñetas", icon: <List className="size-3.5" />, run: () => exec("insertUnorderedList") },
    { label: "1.", title: "Lista numerada", icon: <ListOrdered className="size-3.5" />, run: () => exec("insertOrderedList") },
    { label: "Limpiar", title: "Quitar formato de la selección", icon: <Eraser className="size-3.5" />, run: clearFormatting },
    { label: "Formato automático", title: "Ordenar párrafos y resaltar etiquetas y datos clave (respeta tu formato manual)", icon: <Sparkles className="size-3.5" />, run: applyAutoFormat },
  ];

  return (
    <div className="w-full">
      {/* Barra de formato práctica y directa */}
      <div className="flex flex-wrap items-center gap-1 rounded-t-md border border-b-0 bg-muted/40 p-1">
        {TOOLS.map((tool) => (
          <Button
            key={tool.title}
            type="button"
            variant="outline"
            size="sm"
            title={tool.title}
            aria-label={tool.title}
            onClick={tool.run}
            className={
              "h-7 gap-1 px-2 text-xs font-medium " +
              (tool.label === "Formato automático"
                ? "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 hover:text-amber-900"
                : "")
            }
          >
            {tool.icon}
            <span>{tool.label}</span>
          </Button>
        ))}
      </div>

      {/* Área editable con scroll propio — el contenedor no se descuadra */}
      <div className="relative">
        <div
          ref={editorRef}
          contentEditable
          suppressContentEditableWarning
          role="textbox"
          aria-multiline="true"
          aria-label="Información general del evento"
          onInput={emit}
          onBlur={emit}
          onPaste={handlePaste}
          data-rich-info-editor="1"
          className={
            `${minHeightClass} max-h-[460px] w-full overflow-y-auto rounded-b-md border bg-transparent px-3 py-3 text-sm leading-relaxed text-foreground outline-none focus:ring-1 focus:ring-ring ` +
            CONTENT_STYLES
          }
        />
        {isEmpty && placeholder && (
          <div className="pointer-events-none absolute left-3 top-3 text-sm text-muted-foreground">
            {placeholder}
          </div>
        )}
      </div>

      {hint && <p className="mt-1.5 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export default RichInfoEditor;
