import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET() {
  const services = await prisma.serviceType.findMany({
    orderBy: { sortOrder: "asc" },
    include: { parts: { include: { part: true } } },
  });

  return NextResponse.json({
    services: services.map((service) => ({
      id: service.id,
      name: service.name,
      shortDescription: service.shortDescription,
      description: service.description,
      laborPrice: service.laborPrice,
      durationMinutes: service.durationMinutes,
      icon: service.icon,
      isPopular: service.isPopular,
      parts: service.parts.map((req) => ({
        partId: req.partId,
        partNumber: req.part.partNumber,
        name: req.part.name,
        category: req.part.category,
        price: req.part.price,
        qty: req.qty,
      })),
      partsTotal: service.parts.reduce((sum, req) => sum + req.part.price * req.qty, 0),
      estimatedTotal: service.laborPrice + service.parts.reduce((sum, req) => sum + req.part.price * req.qty, 0),
    })),
  });
}
