import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/lib/password";

// Seed NON-destruktif untuk akun rider demo saja.
// Tidak membuat/menghapus motor, booking, dealer, atau layanan.
const prisma = new PrismaClient();

const DEMO_RIDERS = [
  {
    email: "raka@hdservice.id",
    password: "Raka1234",
    name: "Raka Pratama",
    phone: "0812-9000-1234",
    homeAreaId: "jakarta-selatan",
    homeCity: "Jakarta Selatan",
    homeLatitude: -6.2615,
    homeLongitude: 106.8106,
  },
  {
    email: "dimas@hdservice.id",
    password: "Dimas1234",
    name: "Dimas Saputra",
    phone: "0813-5555-0101",
    homeAreaId: "bandung",
    homeCity: "Bandung",
    homeLatitude: -6.9175,
    homeLongitude: 107.6191,
  },
];

async function main() {
  console.log("Menyiapkan akun rider demo (tanpa menghapus data lain)...");
  for (const { password, ...rider } of DEMO_RIDERS) {
    const passwordHash = hashPassword(password);
    await prisma.rider.upsert({
      where: { email: rider.email },
      update: { ...rider, passwordHash },
      create: { ...rider, passwordHash },
    });
  }
  const [riders, motorcycles, bookings] = await Promise.all([
    prisma.rider.count(),
    prisma.motorcycle.count(),
    prisma.booking.count(),
  ]);
  console.log(`Selesai: ${riders} rider, ${motorcycles} motor, ${bookings} booking.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
