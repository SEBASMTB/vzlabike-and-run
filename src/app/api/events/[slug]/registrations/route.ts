import { db } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { rateLimit, RATE_LIMITS } from "@/lib/rate-limit";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    // PRIVACIDAD: nunca exponer cédula (idNumber) ni fecha de nacimiento
    // de terceros en un endpoint público. La lista pública segura es
    // /api/events/[slug]/participantes (dorsal, nombre, categoría, ciudad).
    const limit = rateLimit(_request, RATE_LIMITS.general);
    if (!limit.success) {
      return NextResponse.json(
        { error: "Demasiadas solicitudes" },
        {
          status: 429,
          headers: { "Retry-After": String(limit.retryAfter) },
        }
      );
    }

    const { slug } = await params;

    const event = await db.event.findUnique({
      where: { slug },
      select: {
        id: true,
        title: true,
        slug: true,
        sportType: true,
        categories: true,
        maxParticipants: true,
      },
    });

    if (!event) {
      return NextResponse.json(
        { error: "Evento no encontrado" },
        { status: 404 }
      );
    }

    // Fetch ALL registrations (pending, confirmed, paid)
    // CAMPOS SEGUROS: sin idNumber ni dateOfBirth (datos personales)
    const registrations = await db.registration.findMany({
      where: {
        eventId: event.id,
      },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        category: true,
      },
    });

    // Group by category
    const grouped: Record<string, typeof registrations> = {};
    for (const reg of registrations) {
      const cat = reg.category || "Sin categoria";
      if (!grouped[cat]) {
        grouped[cat] = [];
      }
      grouped[cat].push(reg);
    }

    // Sort categories alphabetically, but put "Sin categoria" last
    const sortedCategories = Object.keys(grouped).sort((a, b) => {
      if (a === "Sin categoria") return 1;
      if (b === "Sin categoria") return -1;
      return a.localeCompare(b, "es");
    });

    // Build response with categories order
    const categoriesWithRegistrations = sortedCategories.map((cat) => ({
      category: cat,
      count: grouped[cat].length,
      registrations: grouped[cat],
    }));

    return NextResponse.json({
      event: {
        id: event.id,
        title: event.title,
        slug: event.slug,
        sportType: event.sportType,
        maxParticipants: event.maxParticipants,
      },
      totalRegistrations: registrations.length,
      categories: categoriesWithRegistrations,
    });
  } catch {
    return NextResponse.json(
      { error: "Error al obtener inscritos" },
      { status: 500 }
    );
  }
}
