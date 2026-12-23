export interface RiderProfile {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  homeAreaId: string | null;
  homeCity: string | null;
  homeLatitude: number | null;
  homeLongitude: number | null;
}

export interface MotorcycleSummary {
  id: string;
  vin: string;
  plateNumber: string | null;
  model: string;
  year: number;
  mileage: number;
  color: string | null;
  sourceType: string;
  ownerName: string;
  createdAt: string | Date;
  lastService: { date: string; serviceName: string; dealerName: string } | null;
  activeBookings: number;
  nextBooking: {
    id: string;
    code: string;
    status: string;
    date: string;
    timeSlot: string;
    serviceName: string;
  } | null;
}

export interface DealerListItem {
  id: string;
  name: string;
  shortName: string;
  city: string;
  province: string;
  island: string;
  address: string;
  phone: string;
  latitude: number;
  longitude: number;
  isOfficial: boolean;
  totalBays: number;
  hours: Record<string, [string, string] | null>;
  hoursSummary: string;
  workshopNote: string | null;
  openNow: boolean;
  availability: {
    date: string;
    usedBays: number;
    remainingBays: number;
    isClosed: boolean;
    hours: [string, string] | null;
  };
}

export interface ServiceItem {
  id: string;
  name: string;
  shortDescription: string;
  description: string;
  laborPrice: number;
  durationMinutes: number;
  icon: string;
  isPopular: boolean;
  parts: Array<{
    partId: string;
    partNumber: string;
    name: string;
    category: string;
    price: number;
    qty: number;
  }>;
  partsTotal: number;
  estimatedTotal: number;
}

export interface PartItem {
  id: string;
  partNumber: string;
  name: string;
  category: string;
  price: number;
}

export interface BookingApiItem {
  id: string;
  code: string;
  riderName: string;
  riderPhone: string | null;
  date: string;
  timeSlot: string;
  status: string;
  notes: string | null;
  mileageAtService: number | null;
  estimatedTotal: number;
  partsStatus: string | null;
  leadTimeDays: number | null;
  transferFromDealerId: string | null;
  reservedPartsJson: string | null;
  createdAt: string;
  updatedAt: string;
  motorcycle: {
    id: string;
    vin: string;
    plateNumber: string | null;
    model: string;
    year: number;
    mileage: number;
    color: string | null;
    sourceType: string;
    ownerName: string;
  };
  dealer: {
    id: string;
    name: string;
    shortName: string;
    city: string;
    island: string;
    address: string;
    phone: string;
  };
  service: {
    id: string;
    name: string;
    laborPrice: number;
    durationMinutes: number;
    parts: Array<{
      qty: number;
      part: { partNumber: string; name: string; price: number; category: string };
    }>;
  };
  workOrder: {
    id: string;
    status: string;
    technicianNote: string | null;
    estimatedTotal: number;
    additionalEstimateStatus: string;
    additionalEstimateNote: string | null;
    waitingPartsAt: string | null;
    checkedInAt: string;
    completedAt: string | null;
    estimateItems: Array<{
      id: string;
      kind: string;
      description: string;
      partNumber: string | null;
      qty: number;
      unitPrice: number;
      createdAt: string;
    }>;
    events: Array<{
      id: string;
      status: string;
      note: string | null;
      actor: string;
      createdAt: string;
    }>;
  } | null;
}

export interface AdminKpis {
  totalBookings: number;
  monthBookings: number;
  todayBookings: number;
  usedBaysToday: number;
  totalBays: number;
  remainingBaysToday: number;
  waitingParts: number;
  maxAgingDays: number;
  pendingApproval: number;
  pendingApprovalValue: number;
  readyForPickup: number;
  inProgress: number;
}

export interface StockOtherDealer {
  dealerId: string;
  dealerName: string;
  shortName: string;
  city: string;
  island: string;
  stockQty: number;
  reservedQty: number;
  freeQty: number;
  transferDays: number;
}

export interface StockPartRow {
  id: string;
  partNumber: string;
  name: string;
  category: string;
  price: number;
  stockQty: number;
  reservedQty: number;
  freeQty: number;
  leadTimeDays: number;
  transferDays: number;
  networkFree: number;
  status: "available" | "transfer_needed" | "backorder";
  others: StockOtherDealer[];
}

export interface StockDashboardData {
  dealer: { id: string; name: string; shortName: string; city: string; totalBays: number };
  generatedAt: string;
  categories: string[];
  summary: {
    totalSkus: number;
    dealerFree: number;
    dealerReserved: number;
    dealerStock: number;
    networkFree: number;
    outOfStock: number;
    transferAvailable: number;
    backorder: number;
    lowStock: number;
    reservedValue: number;
  };
  parts: StockPartRow[];
}

export interface AdminDashboardData {
  dealer: {
    id: string;
    name: string;
    shortName: string;
    city: string;
    address: string;
    phone: string;
    totalBays: number;
    hoursSummary: string;
    hours: Record<string, [string, string] | null>;
  };
  today: string;
  month: string;
  kpis: AdminKpis;
  bookings: BookingApiItem[];
}
