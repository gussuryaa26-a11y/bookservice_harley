import { PrismaClient } from "@prisma/client";
import { DEALERS, SERVICES } from "./master-data";

// Seed NON-destruktif untuk produksi: hanya mengisi/menyelaraskan data master
// (dealer resmi & paket layanan). Tidak menghapus rider, motor, atau booking.
const prisma = new PrismaClient();

async function main() {
  console.log("Menyelaraskan data master (tanpa menghapus data lain)...");
  for (const { id, ...dealer } of DEALERS) {
    await prisma.dealer.upsert({
      where: { id },
      update: { ...dealer, isOfficial: true },
      create: { id, ...dealer, isOfficial: true },
    });
  }
  for (const { id, ...service } of SERVICES) {
    await prisma.serviceType.upsert({
      where: { id },
      update: service,
      create: { id, ...service },
    });
  }
  const [dealers, services, riders, motorcycles, bookings] = await Promise.all([
    prisma.dealer.count(),
    prisma.serviceType.count(),
    prisma.rider.count(),
    prisma.motorcycle.count(),
    prisma.booking.count(),
  ]);
  console.log(
    `Selesai: ${dealers} dealer, ${services} layanan, ${riders} rider, ${motorcycles} motor, ${bookings} booking.`,
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
