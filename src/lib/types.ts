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
  price: number;
  durationMinutes: number;
  icon: string;
  isPopular: boolean;
}

export interface BookingApiItem {
  id: string;
  code: string;
  riderName: string;
  riderPhone: string | null;
  date: string;
  timeSlot: string;
  status: string;
  statusReason: string | null;
  notes: string | null;
  mileageAtService: number | null;
  estimatedTotal: number;
  confirmedAt: string | null;
  cancelledAt: string | null;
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
    price: number;
    durationMinutes: number;
  };
  workOrder: {
    id: string;
    status: string;
    technicianNote: string | null;
    estimatedTotal: number;
    additionalEstimateStatus: string;
    additionalEstimateNote: string | null;
    checkedInAt: string;
    completedAt: string | null;
    estimateItems: Array<{
      id: string;
      kind: string;
      description: string;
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
  pendingConfirmation: number;
  pendingToday: number;
  confirmedToday: number;
  waitingApproval: number;
  pendingApprovalValue: number;
  readyForPickup: number;
  inProgress: number;
  cancelled: number;
  completed: number;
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
