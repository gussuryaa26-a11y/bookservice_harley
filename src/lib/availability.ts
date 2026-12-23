import type { Prisma } from "@prisma/client";
import {
  ACTIVE_BAY_STATUSES,
  getDayHours,
  getSlotsForDate,
  toDateKey,
} from "@/lib/constants";

type Db = Prisma.TransactionClient;

export type PartsStatus = "available" | "transfer_needed" | "backorder";

export interface AlternativeDealer {
  dealer_id: string;
  dealer_name: string;
  city: string;
  island: string;
  phone: string;
  available_qty: number;
  transfer_days: number;
}

export interface PartAvailability {
  part_number: string;
  name: string;
  selected_dealer_stock: number;
  status: PartsStatus;
  lead_time_days: number;
  alternative_dealers: AlternativeDealer[];
  requested_qty: number;
  stock_qty: number;
  reserved_qty: number;
  price: number;
  part_id: string;
}

export interface ServicePartCheck {
  part_id: string;
  part_number: string;
  name: string;
  qty: number;
  price: number;
  status: PartsStatus;
  lead_time_days: number;
  selected_dealer_stock: number;
  stock_qty: number;
  reserved_qty: number;
  alternative_dealers: AlternativeDealer[];
}

export interface ServiceAvailability {
  status: PartsStatus;
  leadTimeDays: number;
  transferFromDealerId: string | null;
  items: ServicePartCheck[];
  partsTotal: number;
  laborPrice: number;
  estimatedTotal: number;
}

const SEVERITY: Record<PartsStatus, number> = {
  available: 0,
  transfer_needed: 1,
  backorder: 2,
};

/**
 * BR-07 & BR-08 — ketersediaan satu part pada dealer terpilih.
 * Available Qty = stockQty - reservedQty. Hanya stok bebas yang ditawarkan.
 */
export async function checkPartAvailability(
  db: Db,
  partNumber: string,
  dealerId: string,
  qty = 1,
): Promise<PartAvailability | null> {
  const needed = Math.max(1, Math.floor(qty));
  const part = await db.part.findUnique({
    where: { partNumber: partNumber.trim().toUpperCase() },
    include: {
      stocks: {
        include: { dealer: true },
      },
    },
  });
  if (!part) return null;

  const selected = part.stocks.find((s) => s.dealerId === dealerId);
  const stockQty = selected?.stockQty ?? 0;
  const reservedQty = selected?.reservedQty ?? 0;
  const free = Math.max(0, stockQty - reservedQty);

  if (free >= needed) {
    return {
      part_number: part.partNumber,
      name: part.name,
      selected_dealer_stock: free,
      status: "available",
      lead_time_days: 0,
      alternative_dealers: [],
      requested_qty: needed,
      stock_qty: stockQty,
      reserved_qty: reservedQty,
      price: part.price,
      part_id: part.id,
    };
  }

  const alternatives: AlternativeDealer[] = part.stocks
    .filter((s) => s.dealerId !== dealerId && s.dealer.isOfficial)
    .map((s) => ({
      dealer_id: s.dealerId,
      dealer_name: s.dealer.name,
      city: s.dealer.city,
      island: s.dealer.island,
      phone: s.dealer.phone,
      available_qty: Math.max(0, s.stockQty - s.reservedQty),
      transfer_days: s.transferDays,
    }))
    .filter((a) => a.available_qty >= needed)
    .sort((a, b) => a.transfer_days - b.transfer_days || b.available_qty - a.available_qty);

  if (alternatives.length > 0) {
    return {
      part_number: part.partNumber,
      name: part.name,
      selected_dealer_stock: free,
      status: "transfer_needed",
      lead_time_days: alternatives[0].transfer_days,
      alternative_dealers: alternatives,
      requested_qty: needed,
      stock_qty: stockQty,
      reserved_qty: reservedQty,
      price: part.price,
      part_id: part.id,
    };
  }

  return {
    part_number: part.partNumber,
    name: part.name,
    selected_dealer_stock: free,
    status: "backorder",
    lead_time_days: selected?.leadTimeDays ?? 14,
    alternative_dealers: [],
    requested_qty: needed,
    stock_qty: stockQty,
    reserved_qty: reservedQty,
    price: part.price,
    part_id: part.id,
  };
}

/** BR-08 — agregasi status semua part yang dibutuhkan satu paket servis. */
export async function checkServiceParts(
  db: Db,
  serviceId: string,
  dealerId: string,
): Promise<ServiceAvailability | null> {
  const service = await db.serviceType.findUnique({
    where: { id: serviceId },
    include: { parts: { include: { part: true } } },
  });
  if (!service) return null;

  const items: ServicePartCheck[] = [];
  for (const req of service.parts) {
    const result = await checkPartAvailability(db, req.part.partNumber, dealerId, req.qty);
    if (!result) continue;
    items.push({
      part_id: result.part_id,
      part_number: result.part_number,
      name: result.name,
      qty: req.qty,
      price: result.price,
      status: result.status,
      lead_time_days: result.lead_time_days,
      selected_dealer_stock: result.selected_dealer_stock,
      stock_qty: result.stock_qty,
      reserved_qty: result.reserved_qty,
      alternative_dealers: result.alternative_dealers,
    });
  }

  let status: PartsStatus = "available";
  for (const item of items) {
    if (SEVERITY[item.status] > SEVERITY[status]) status = item.status;
  }

  const notReady = items.filter((i) => i.status !== "available");
  const leadTimeDays = notReady.reduce((max, i) => Math.max(max, i.lead_time_days), 0);
  const transferSource = items.find((i) => i.status === "transfer_needed");
  const transferFromDealerId =
    status === "transfer_needed" && transferSource?.alternative_dealers[0]
      ? transferSource.alternative_dealers[0].dealer_id
      : null;

  const partsTotal = items.reduce((sum, i) => sum + i.price * i.qty, 0);

  return {
    status,
    leadTimeDays: status === "available" ? 0 : leadTimeDays,
    transferFromDealerId,
    items,
    partsTotal,
    laborPrice: service.laborPrice,
    estimatedTotal: service.laborPrice + partsTotal,
  };
}

/** BR-08 — alokasikan stok bebas untuk booking yang disahkan. */
export async function reserveServiceParts(
  db: Db,
  serviceId: string,
  dealerId: string,
): Promise<Array<{ partId: string; qty: number }>> {
  const service = await db.serviceType.findUnique({
    where: { id: serviceId },
    include: { parts: true },
  });
  if (!service) return [];
  const snapshot: Array<{ partId: string; qty: number }> = [];
  for (const req of service.parts) {
    const stock = await db.partStock.findUnique({
      where: { partId_dealerId: { partId: req.partId, dealerId } },
    });
    if (!stock) continue;
    const free = stock.stockQty - stock.reservedQty;
    if (free < req.qty) {
      throw new Error(`Stok ${req.partId} tidak lagi mencukupi`);
    }
    await db.partStock.update({
      where: { id: stock.id },
      data: { reservedQty: { increment: req.qty } },
    });
    snapshot.push({ partId: req.partId, qty: req.qty });
  }
  return snapshot;
}

/** BR-08 — saat servis selesai, part yang dialokasikan dikonsumsi dari stok. */
export async function consumeReservedParts(
  db: Db,
  dealerId: string,
  reservedPartsJson: string | null,
): Promise<void> {
  if (!reservedPartsJson) return;
  let snapshot: Array<{ partId: string; qty: number }> = [];
  try {
    snapshot = JSON.parse(reservedPartsJson);
  } catch {
    return;
  }
  for (const item of snapshot) {
    const stock = await db.partStock.findUnique({
      where: { partId_dealerId: { partId: item.partId, dealerId } },
    });
    if (!stock) continue;
    await db.partStock.update({
      where: { id: stock.id },
      data: {
        stockQty: Math.max(0, stock.stockQty - item.qty),
        reservedQty: Math.max(0, stock.reservedQty - item.qty),
      },
    });
  }
}

export interface DealerDateAvailability {
  date: string;
  totalBays: number;
  usedBays: number;
  remainingBays: number;
  isClosed: boolean;
  hours: [string, string] | null;
  slots: Array<{ time: string; booked: number; available: boolean }>;
}

/**
 * BR-05 — Sisa Bay = totalBays - jumlah Work Order/booking aktif pada tanggal terpilih.
 * Status aktif = semua status di luar READY_FOR_PICKUP & COMPLETED (PENDING belum memakai bay).
 */
export async function getDealerAvailability(
  db: Db,
  dealerId: string,
  date: string = toDateKey(),
): Promise<DealerDateAvailability | null> {
  const dealer = await db.dealer.findUnique({ where: { id: dealerId } });
  if (!dealer) return null;

  const active = await db.booking.findMany({
    where: { dealerId, date, status: { in: ACTIVE_BAY_STATUSES } },
    select: { timeSlot: true },
  });

  const totalBays = dealer.totalBays;
  const usedBays = active.length;
  const remainingBays = Math.max(0, totalBays - usedBays);
  const dayHours = getDayHours(dealer.hoursJson, date);
  const baseSlots = getSlotsForDate(dealer.hoursJson, date);

  const counts = new Map<string, number>();
  for (const b of active) counts.set(b.timeSlot, (counts.get(b.timeSlot) ?? 0) + 1);

  const slots = baseSlots.map((time) => {
    const booked = counts.get(time) ?? 0;
    return {
      time,
      booked,
      available: booked < totalBays && remainingBays > 0,
    };
  });

  return {
    date,
    totalBays,
    usedBays,
    remainingBays,
    isClosed: !dayHours,
    hours: dayHours,
    slots,
  };
}
