import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/lib/password";
import { DEALERS, SERVICES } from "./master-data";

const prisma = new PrismaClient();
const DAY = 24 * 60 * 60 * 1000;
const now = new Date();
const daysAgo = (n: number) => new Date(now.getTime() - n * DAY);

const MOTORCYCLES = [
  { id: "moto-raka-street-glide", vin: "1HD1KBM13PB612345", plateNumber: "B 6060 HD", model: "Street Glide", year: 2023, mileage: 12400, color: "Vivid Black", sourceType: "ATP", ownerName: "Raka Pratama" },
  { id: "moto-raka-pan-america", vin: "1HD1YAJ18NB620417", plateNumber: "B 1250 PA", model: "Pan America 1250 Special", year: 2023, mileage: 18750, color: "Baja Orange", sourceType: "IU", ownerName: "Raka Pratama" },
  { id: "moto-dimas-fatboy", vin: "1HD1YJ412NB630118", plateNumber: "B 114 FB", model: "Fat Boy 114", year: 2022, mileage: 8900, color: "Vivid Black", sourceType: "ATP", ownerName: "Dimas Saputra" },
];

async function main() {
  console.log("Membersihkan data lama...");
  await prisma.rider.deleteMany();
  await prisma.booking.deleteMany();
  await prisma.motorcycle.deleteMany();
  await prisma.serviceType.deleteMany();
  await prisma.dealer.deleteMany();

  console.log("Seeding akun rider demo...");
  const demoRiders = [
    { email: "raka@hdservice.id", password: "Raka1234", name: "Raka Pratama", phone: "0812-9000-1234", homeAreaId: "jakarta-selatan", homeCity: "Jakarta Selatan", homeLatitude: -6.2615, homeLongitude: 106.8106 },
    { email: "dimas@hdservice.id", password: "Dimas1234", name: "Dimas Saputra", phone: "0813-5555-0101", homeAreaId: "bandung", homeCity: "Bandung", homeLatitude: -6.9175, homeLongitude: 107.6191 },
  ];
  for (const r of demoRiders) {
    await prisma.rider.create({ data: { email: r.email, passwordHash: hashPassword(r.password), name: r.name, phone: r.phone, homeAreaId: r.homeAreaId, homeCity: r.homeCity, homeLatitude: r.homeLatitude, homeLongitude: r.homeLongitude } });
  }

  console.log("Seeding dealer resmi, layanan, dan garasi...");
  for (const dealer of DEALERS) await prisma.dealer.create({ data: { ...dealer, isOfficial: true } });
  for (const service of SERVICES) await prisma.serviceType.create({ data: service });
  for (const moto of MOTORCYCLES) await prisma.motorcycle.create({ data: { ...moto, createdAt: daysAgo(400) } });

  console.log(`Selesai: ${DEALERS.length} dealer, ${SERVICES.length} layanan, ${MOTORCYCLES.length} motor, 0 booking.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
