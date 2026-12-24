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
  totalBookings: number;
  nextBooking: {
    id: string;
    code: string;
    status: string;
    date: string;
    timeSlot: string;
    serviceName: string;
    zoneLabel?: string;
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
  slotCapacity: number;
  timezone: string;
  zoneLabel: string;
  hours: Record<string, [string, string] | null>;
  hoursSummary: string;
  workshopNote: string | null;
  openNow: boolean;
  availability: {
    date: string;
    totalSlots: number;
    totalWaves: number;
    usedSlots: number;
    remainingSlots: number;
    activeBookings: number;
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
  durationMinutes: number;
  status: string;
  statusReason: string | null;
  checkinToken: string | null;
  checkedInAt: string | null;
  notes: string | null;
  mileageAtService: number | null;
  estimatedTotal: number;
  confirmedAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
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
    timezone: string;
  };
  service: {
    id: string;
    name: string;
    price: number;
    durationMinutes: number;
  };
}

export interface AdminKpis {
  totalBookings: number;
  monthBookings: number;
  todayBookings: number;
  currentWave: string | null;
  usedSlotsNow: number;
  slotCapacity: number;
  remainingSlotsNow: number;
  totalSlotsToday: number;
  remainingSlotsToday: number;
  confirmedToday: number;
  inProgress: number;
  completed: number;
  cancelled: number;
}

export interface AdminDashboardData {
  dealer: {
    id: string;
    name: string;
    shortName: string;
    city: string;
    address: string;
    phone: string;
    slotCapacity: number;
    timezone: string;
    zoneLabel: string;
    hoursSummary: string;
    hours: Record<string, [string, string] | null>;
  };
  today: string;
  month: string;
  kpis: AdminKpis;
  bookings: BookingApiItem[];
}

export interface AvailabilitySlotItem {
  time: string;
  endTime: string;
  booked: number;
  remaining: number;
  available: boolean;
}

export interface AdminAvailabilityDate {
  date: string;
  serviceId: string | null;
  serviceName: string | null;
  durationMinutes: number;
  slotCapacity: number;
  timezone: string;
  zoneLabel: string;
  isClosed: boolean;
  hours: [string, string] | null;
  totalWaves: number;
  totalSlots: number;
  activeBookings: number;
  confirmedBookings: number;
  inProgressBookings: number;
  maxWaveUsed: number;
  remainingSlots: number;
  slots: AvailabilitySlotItem[];
}

export interface AdminAvailabilityResponse {
  dealerId: string;
  dealerName: string;
  slotCapacity: number;
  from: string;
  days: number;
  dates: AdminAvailabilityDate[];
}
