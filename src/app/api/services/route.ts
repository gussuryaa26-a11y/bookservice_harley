import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET() {
  const services = await prisma.serviceType.findMany({ orderBy: { sortOrder: "asc" } });

  return NextResponse.json({
    services: services.map((service) => ({
      id: service.id,
      name: service.name,
      shortDescription: service.shortDescription,
      description: service.description,
      price: service.price,
      durationMinutes: service.durationMinutes,
      icon: service.icon,
      isPopular: service.isPopular,
    })),
  });
}
