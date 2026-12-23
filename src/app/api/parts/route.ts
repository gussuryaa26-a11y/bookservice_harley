import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET() {
  const parts = await prisma.part.findMany({ orderBy: { name: "asc" } });
  return NextResponse.json({
    parts: parts.map((part) => ({
      id: part.id,
      partNumber: part.partNumber,
      name: part.name,
      category: part.category,
      price: part.price,
    })),
  });
}
