import type { Prisma } from "@prisma/client";
import { todayJakartaKey } from "@/lib/constants";

/** Relasi lengkap yang dipakai halaman detail rider & admin. */
export const BOOKING_INCLUDE = {
  motorcycle: true,
  dealer: true,
  service: { include: { parts: { include: { part: true } } } },
  workOrder: {
    include: {
      estimateItems: { orderBy: { createdAt: "asc" } },
      events: { orderBy: { createdAt: "desc" } },
    },
  },
} satisfies Prisma.BookingInclude;

export type BookingDetail = Prisma.BookingGetPayload<{ include: typeof BOOKING_INCLUDE }>;

export async function getBookingDetail(db: Prisma.TransactionClient, id: string): Promise<BookingDetail | null> {
  return db.booking.findUnique({ where: { id }, include: BOOKING_INCLUDE });
}

/** Kode booking unik: HD-YYMM-0001 (counter per bulan, aman terhadap duplikasi). */
export async function nextBookingCode(db: Prisma.TransactionClient): Promise<string> {
  const datePart = todayJakartaKey().slice(2, 7).replace("-", "");
  const prefix = `HD-${datePart}-`;
  const existing = await db.booking.findMany({
    where: { code: { startsWith: prefix } },
    select: { code: true },
  });
  let max = 0;
  for (const row of existing) {
    const n = Number.parseInt(row.code.slice(prefix.length), 10);
    if (Number.isFinite(n) && n > max) max = n;
  }
  return `${prefix}${String(max + 1).padStart(4, "0")}`;
}
