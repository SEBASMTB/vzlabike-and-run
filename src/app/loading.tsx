import { VbrLoader } from "@/components/VbrLoader";

export default function Loading() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-background">
      <div className="flex flex-col items-center gap-4">
        {/* Logo VBR animado (respeta prefers-reduced-motion) en lugar del
            circulito genérico de espera */}
        <VbrLoader className="size-14 text-red-600" />
        <p className="text-sm text-muted-foreground">Cargando...</p>
      </div>
    </div>
  );
}
