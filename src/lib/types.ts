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
  slotCapacity: number;
  hours: Record<string, [string, string] | null>;
  hoursSummary: string;
  workshopNote: string | null;
  openNow: boolean;
  availability: {
    date: string;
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
  usedSlotsNow: number;
  slotCapacity: number;
  remainingSlotsNow: number;
  peakUsedSlotsToday: number;
  pendingConfirmation: number;
  pendingToday: number;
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

export interface HourlyOccupancyItem {
  hour: string;
  endHour: string;
  used: number;
  remaining: number;
  full: boolean;
}

export interface AdminAvailabilityDate {
  date: string;
  serviceId: string | null;
  serviceName: string | null;
  durationMinutes: number;
  slotCapacity: number;
  isClosed: boolean;
  hours: [string, string] | null;
  activeBookings: number;
  pendingBookings: number;
  confirmedBookings: number;
  inProgressBookings: number;
  peakUsedSlots: number;
  remainingSlots: number;
  slots: AvailabilitySlotItem[];
  hourly: HourlyOccupancyItem[];
}

export interface AdminAvailabilityResponse {
  dealerId: string;
  dealerName: string;
  slotCapacity: number;
  from: string;
  days: number;
  dates: AdminAvailabilityDate[];
}
