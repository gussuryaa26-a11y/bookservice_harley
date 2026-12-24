/**
 * Smoke test API end-to-end — H-D Service Hub Indonesia (sistem booking servis online).
 * Jalankan saat server aktif dan database sudah di-seed:
 *   BASE_URL=http://localhost:3001 node scripts/smoke-test.mjs
 *
 * PERINGATAN: tes ini MENULIS data uji. Setelah selesai jalankan `npm run db:seed`.
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const BASE = process.env.BASE_URL || "http://localhost:3001";
const PIN = process.env.ADMIN_PIN || "1234";
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

function addDays(key, n) {
  const [y, m, d] = key.split("-").map(Number);
  const dt = new Date(y, m - 1, d, 12);
  dt.setDate(dt.getDate() + n);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
}

let passed = 0;
let failed = 0;
const failures = [];
let riderCookie = "";

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  PASS  ${name}`);
  } catch (error) {
    failed++;
    failures.push({ name, error: error.message });
    console.log(`  FAIL  ${name}\n        ${error.message}`);
  }
}

async function api(path, { method = "GET", body, headers = {}, noAuth = false } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(riderCookie && !noAuth ? { Cookie: riderCookie } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try {
    json = await res.json();
  } catch {
    /* non-JSON */
  }
  const setCookie = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [];
  return { status: res.status, json, setCookie };
}

const adminHeaders = (dealerId) => ({ "x-admin-pin": PIN, "x-dealer-id": dealerId });
const patchAsAdmin = (id, dealerId, body) => api(`/api/bookings/${id}`, { method: "PATCH", headers: adminHeaders(dealerId), body });

async function createTestMoto(suffix) {
  const vin = `1HD1KBM19NB${String(suffix).padStart(6, "0")}`.slice(0, 17);
  const plate = `Z ${String(suffix).padStart(4, "0")} TST`;
  const res = await api("/api/motorcycles", { method: "POST", body: { vin, plateNumber: plate, model: "Model Isian Manual", year: 2023, mileage: 1000, sourceType: "ATP" } });
  assert(res.status === 201, `gagal membuat motor uji: ${res.status} ${JSON.stringify(res.json)}`);
  assert(res.json.motorcycle.model === "Street Glide", `model harus teridentifikasi dari VIN, dapat ${res.json.motorcycle.model}`);
  return { motorcycleId: res.json.motorcycle.id, vin, plate };
}

const createBooking = (motorcycleId, dealerId, serviceId, date, timeSlot) =>
  api("/api/bookings", { method: "POST", body: { motorcycleId, dealerId, serviceId, date, timeSlot } });

async function main() {
  console.log(`\nH-D Service Hub smoke test (sistem booking servis) @ ${BASE}\n`);

  const badLogin = await api("/api/auth/rider/login", { method: "POST", body: { email: "raka@hdservice.id", password: "salah" } });
  const loginRes = await api("/api/auth/rider/login", { method: "POST", body: { email: "RAKA@hdservice.id ", password: "Raka1234" } });
  const setCookieHeader = loginRes.setCookie.find((c) => c.startsWith("hd_rider_session=")) || "";
  riderCookie = setCookieHeader.split(";")[0];
  const secondLogin = await api("/api/auth/rider/login", { method: "POST", body: { email: "dimas@hdservice.id", password: "Dimas1234" } });

  const stamp = String(Date.now()).slice(-6);
  const motos = [];
  for (let i = 0; i < 4; i++) motos.push(await createTestMoto(Number(`${stamp.slice(-3)}${i}`)));

  await test("Autentikasi rider: 2 akun demo, password salah ditolak, cookie HttpOnly, endpoint terlindungi", async () => {
    assert(badLogin.status === 401, `password salah harus 401, dapat ${badLogin.status}`);
    assert(loginRes.status === 200 && loginRes.json.rider?.name === "Raka Pratama", "login Raka gagal");
    assert(setCookieHeader && /HttpOnly/i.test(setCookieHeader) && /SameSite=Lax/i.test(setCookieHeader), "cookie sesi tidak aman");
    assert(secondLogin.status === 200 && secondLogin.json.rider?.name === "Dimas Saputra", "login Dimas gagal");
    assert((await api("/api/auth/rider/me")).json.rider.email === "raka@hdservice.id", "sesi /me tidak sesuai");
    assert((await api("/api/motorcycles", { noAuth: true })).status === 401, "GET motor tanpa sesi harus 401");
    assert((await api("/api/bookings", { noAuth: true })).status === 401, "GET booking tanpa sesi harus 401");
    assert((await api("/api/motorcycles/lookup", { method: "POST", noAuth: true, body: { vin: "1HD1KBM13PB612345" } })).status === 401, "lookup tanpa sesi harus 401");
  });

  await test("Pendaftaran rider baru: validasi, email & nama unik, password kuat, langsung dapat sesi", async () => {
    const suffix = String(Date.now()).slice(-5);
    const letters = suffix.split("").map((d) => "abcdefghij"[Number(d)]).join("");
    const newEmail = `rider.${suffix}@example.com`;
    const newName = `Rider ${letters}`;
    const weak = await api("/api/auth/rider/register", { method: "POST", noAuth: true, body: { name: newName, email: newEmail, password: "12345678" } });
    assert(weak.status === 422 && weak.json.errors?.password, "password tanpa huruf harus 422");
    const shortPw = await api("/api/auth/rider/register", { method: "POST", noAuth: true, body: { name: newName, email: newEmail, password: "abc1" } });
    assert(shortPw.status === 422 && shortPw.json.errors?.password, "password < 8 karakter harus 422");
    const created = await api("/api/auth/rider/register", { method: "POST", noAuth: true, body: { name: newName, email: newEmail.toUpperCase(), phone: "0812-3456-7890", password: "Rahasia123" } });
    assert(created.status === 201 && created.json.rider?.email === newEmail && created.json.rider?.name === newName, `registrasi gagal: ${created.status} ${JSON.stringify(created.json)}`);
    assert(created.json.rider.homeAreaId === null && !("passwordHash" in created.json.rider), "profil awal pendaftar tidak sesuai");
    const newCookieHeader = created.setCookie.find((c) => c.startsWith("hd_rider_session=")) || "";
    assert(newCookieHeader && /HttpOnly/i.test(newCookieHeader), "registrasi harus langsung memberi cookie sesi HttpOnly");
    const dupEmail = await api("/api/auth/rider/register", { method: "POST", noAuth: true, body: { name: `Lain ${letters}`, email: newEmail, password: "Rahasia123" } });
    assert(dupEmail.status === 409 && dupEmail.json.errors?.email, "email duplikat harus 409");
    const dupName = await api("/api/auth/rider/register", { method: "POST", noAuth: true, body: { name: newName, email: `lain.${suffix}@example.com`, password: "Rahasia123" } });
    assert(dupName.status === 409 && dupName.json.errors?.name, "nama duplikat harus 409");
    const savedCookie = riderCookie;
    riderCookie = newCookieHeader.split(";")[0];
    const me = await api("/api/auth/rider/me");
    riderCookie = savedCookie;
    assert(me.status === 200 && me.json.rider.email === newEmail, "sesi pendaftar baru tidak valid");
  });

  await test("Lokasi tempat tinggal rider: validasi area, butuh sesi, tersimpan untuk rekomendasi dealer", async () => {
    assert((await api("/api/rider/location", { method: "PATCH", noAuth: true, body: { areaId: "bandung" } })).status === 401, "tanpa sesi harus 401");
    const invalid = await api("/api/rider/location", { method: "PATCH", body: { areaId: "kota-fiktif" } });
    assert(invalid.status === 422, `area tidak dikenal harus 422, dapat ${invalid.status}`);
    const moved = await api("/api/rider/location", { method: "PATCH", body: { areaId: "bandung" } });
    assert(moved.status === 200 && moved.json.rider.homeCity === "Bandung", "gagal menyimpan lokasi Bandung");
    assert((await api("/api/auth/rider/me")).json.rider.homeCity === "Bandung", "lokasi baru tidak terbaca di /me");
    assert((await api("/api/rider/location", { method: "PATCH", body: { areaId: "jakarta-selatan" } })).json.rider.homeCity === "Jakarta Selatan", "gagal mengembalikan lokasi");
  });

  await test("Data master: 6 dealer resmi, 5 layanan harga paket, API stok/approval sudah tidak ada", async () => {
    const dealers = await api("/api/dealers");
    assert(dealers.status === 200 && dealers.json.dealers.length === 6, `jumlah dealer ${dealers.json.dealers?.length}`);
    assert(dealers.json.dealers.every((d) => d.isOfficial === true && typeof d.latitude === "number" && d.hoursSummary), "data dealer tidak lengkap");
    assert((await api("/api/dealers?island=Bali")).json.dealers.length === 1, "filter pulau gagal");
    const services = (await api("/api/services")).json.services;
    assert(services.length === 5 && services.every((s) => typeof s.price === "number" && !("parts" in s)), "layanan masih memuat part");
    assert((await api("/api/parts/availability?partNumber=X&dealerId=indomobil-jakarta")).status === 404, "API parts masih ada");
    assert((await api("/api/admin/stock?dealerId=indomobil-jakarta", { headers: adminHeaders("indomobil-jakarta") })).status === 404, "API stok masih ada");
    assert((await api("/api/work-orders/x/estimate-items", { method: "POST", headers: adminHeaders("indomobil-jakarta"), body: {} })).status === 404, "API estimasi masih ada");
  });

  await test("Lookup VIN: database tanpa riwayat servis, vin_decoder, not_found, validasi panjang", async () => {
    const db = await api("/api/motorcycles/lookup", { method: "POST", body: { vin: "1hd1kbm13pb612345" } });
    assert(db.status === 200 && db.json.source === "database", `source ${db.json.source}`);
    assert(!("history" in db.json) && db.json.motorcycle.model === "Street Glide", "lookup masih mengembalikan riwayat");
    assert(db.json.motorcycle.isOwnedByRider === true, "penanda kepemilikan hilang");
    const other = await api("/api/motorcycles/lookup", { method: "POST", body: { vin: "1HD1YJ412NB630118" } });
    assert(other.json.motorcycle.isOwnedByRider === false && other.json.motorcycle.ownerName === "Rider lain", "data pemilik lain bocor");
    const decoded = await api("/api/motorcycles/lookup", { method: "POST", body: { vin: "1hd1kbm1 9nb999999" } });
    assert(decoded.json.source === "vin_decoder" && decoded.json.data.model === "Street Glide", "decoder gagal");
    assert((await api("/api/motorcycles/lookup", { method: "POST", body: { vin: "1HD1ZZZ19NB000001" } })).json.source === "not_found", "not_found gagal");
    assert((await api("/api/motorcycles/lookup", { method: "POST", body: { vin: "PENDEK" } })).status === 400, "VIN pendek harus 400");
  });

  await test("BR-01: normalisasi VIN/plat, VIN 17 karakter, VIN & plat unik, sourceType ATP/IU", async () => {
    const invalid = await api("/api/motorcycles", { method: "POST", body: { vin: "1HD1KBM1", model: "X", year: 2023, mileage: 0, sourceType: "ATP" } });
    assert(invalid.status === 422 && invalid.json.errors.vin, "VIN pendek harus 422");
    const dupVin = await api("/api/motorcycles", { method: "POST", body: { vin: motos[0].vin.toLowerCase(), plateNumber: "Z 9999 DUP", model: "Test", year: 2023, mileage: 0, sourceType: "ATP" } });
    assert(dupVin.status === 409 && dupVin.json.errors.vin, "VIN duplikat harus 409");
    const dupPlate = await api("/api/motorcycles", { method: "POST", body: { vin: `1HD1KBM19NB${stamp}`, plateNumber: motos[0].plate.toLowerCase(), model: "Test", year: 2023, mileage: 0, sourceType: "ATP" } });
    assert(dupPlate.status === 409 && dupPlate.json.errors.plateNumber, "plat duplikat harus 409");
    assert((await api("/api/motorcycles", { method: "POST", body: { vin: "1HD1KBM19NB111111", year: 2023, mileage: 0, sourceType: "LAIN" } })).status === 422, "sourceType salah harus 422");
    const unknownVin = await api("/api/motorcycles", { method: "POST", body: { vin: "1HD1ZZZ19NB111111", model: "Isian Manual", year: 2023, mileage: 0, sourceType: "ATP" } });
    assert(unknownVin.status === 422 && unknownVin.json.errors.vin, "VIN di luar katalog harus 422 dan tidak bisa diisi model manual");
  });

  await test("Admin: PIN, scoping dealer, KPI dashboard 5 status tanpa approval/teknisi", async () => {
    assert((await api("/api/admin/verify", { method: "POST", body: { pin: "0000", dealerId: "indomobil-jakarta" } })).status === 401, "PIN salah harus 401");
    assert((await api("/api/admin/verify", { method: "POST", body: { pin: PIN, dealerId: "indomobil-jakarta" } })).status === 200, "PIN benar gagal");
    const dash = await api("/api/admin/dashboard?dealerId=indomobil-jakarta", { headers: adminHeaders("indomobil-jakarta") });
    assert(dash.status === 200, `dashboard ${dash.status}`);
    for (const key of ["totalBookings", "usedBaysToday", "totalBays", "pendingConfirmation", "inProgress", "completed", "cancelled"]) assert(typeof dash.json.kpis[key] === "number", `KPI ${key} hilang`);
    for (const old of ["waitingParts", "maxAgingDays", "waitingApproval", "pendingApprovalValue", "readyForPickup"]) assert(!(old in dash.json.kpis), `KPI lama ${old} masih ada`);
    assert(dash.json.bookings.every((b) => !("workOrder" in b) && !("approval" in b)), "relasi work order masih ada di booking");
    assert((await api("/api/admin/dashboard?dealerId=indomobil-jakarta")).status === 401, "tanpa PIN harus 401");
    assert((await api("/api/admin/dashboard?dealerId=indomobil-jakarta", { headers: adminHeaders("sarana-bali") })).status === 403, "dealer lain harus 403");
  });

  const plazaDate = today;
  const plazaBefore = await api(`/api/dealers/plaza-surabaya/availability?date=${plazaDate}`);
  const bookings = [];

  await test("Booking baru selalu PENDING, belum memakai bay, estimasi = harga paket", async () => {
    const remainingBefore = plazaBefore.json.remainingBays;
    assert(remainingBefore >= 3, `butuh sisa bay >= 3, dapat ${remainingBefore}`);
    for (let i = 0; i < 4; i++) {
      const res = await createBooking(motos[i].motorcycleId, "plaza-surabaya", "diagnostic", plazaDate, "09:00");
      assert(res.status === 201, `booking ke-${i + 1} gagal: ${res.status} ${JSON.stringify(res.json)}`);
      assert(res.json.status === "PENDING" && res.json.booking.status === "PENDING", `status awal harus PENDING, dapat ${res.json.status}`);
      assert(res.json.booking.estimatedTotal === 350000, "estimasi harus sama dengan harga paket");
      bookings.push(res.json.booking);
    }
    const after = await api(`/api/dealers/plaza-surabaya/availability?date=${plazaDate}`);
    assert(after.json.remainingBays === remainingBefore, "PENDING tidak boleh mengurangi sisa bay");
  });

  await test("Admin: Pending → Confirmed memakai bay; Pending melepas bay; konfirmasi ditolak saat bay penuh", async () => {
    const before = await api(`/api/dealers/plaza-surabaya/availability?date=${plazaDate}`);
    const first = await patchAsAdmin(bookings[0].id, "plaza-surabaya", { status: "CONFIRMED" });
    assert(first.status === 200 && first.json.booking.status === "CONFIRMED" && first.json.booking.confirmedAt, "konfirmasi pertama gagal");
    const toPending = await patchAsAdmin(bookings[0].id, "plaza-surabaya", { status: "PENDING", reason: "Menunggu ketersediaan suku cadang." });
    assert(toPending.status === 200 && toPending.json.booking.status === "PENDING" && toPending.json.booking.confirmedAt === null, "CONFIRMED → PENDING gagal");
    assert((await api(`/api/dealers/plaza-surabaya/availability?date=${plazaDate}`)).json.remainingBays === before.json.remainingBays, "PENDING harus melepas bay");
    assert((await patchAsAdmin(bookings[0].id, "plaza-surabaya", { status: "CONFIRMED" })).status === 200, "konfirmasi ulang gagal");
    assert((await patchAsAdmin(bookings[1].id, "plaza-surabaya", { status: "CONFIRMED" })).status === 200, "konfirmasi kedua gagal");
    assert((await patchAsAdmin(bookings[2].id, "plaza-surabaya", { status: "CONFIRMED" })).status === 200, "konfirmasi ketiga gagal");
    const full = await patchAsAdmin(bookings[3].id, "plaza-surabaya", { status: "CONFIRMED" });
    assert(full.status === 409, `konfirmasi saat bay penuh harus 409, dapat ${full.status}`);
    assert((await api(`/api/bookings/${bookings[3].id}`)).json.booking.status === "PENDING", "status harus tetap PENDING");
  });

  await test("Admin: CANCELLED wajib alasan, final, melepas bay; booking CANCELLED tidak bisa dikonfirmasi lagi", async () => {
    assert((await patchAsAdmin(bookings[3].id, "plaza-surabaya", { status: "CANCELLED" })).status === 422, "cancel tanpa alasan harus 422");
    const cancelling = await patchAsAdmin(bookings[1].id, "plaza-surabaya", { status: "CANCELLED", reason: "Suku cadang tidak tersedia di dealer." });
    assert(cancelling.status === 200 && cancelling.json.booking.status === "CANCELLED" && cancelling.json.booking.cancelledAt, "cancel booking CONFIRMED gagal");
    assert(cancelling.json.booking.statusReason === "Suku cadang tidak tersedia di dealer.", "alasan cancel tidak tersimpan");
    const fourth = await patchAsAdmin(bookings[3].id, "plaza-surabaya", { status: "CONFIRMED" });
    assert(fourth.status === 200 && fourth.json.booking.status === "CONFIRMED", "bay yang dilepas harus bisa dipakai konfirmasi lain");
    assert((await patchAsAdmin(bookings[1].id, "plaza-surabaya", { status: "CONFIRMED" })).status === 409, "CANCELLED tidak boleh dikonfirmasi lagi");
    assert((await patchAsAdmin(bookings[1].id, "plaza-surabaya", { status: "IN_PROGRESS" })).status === 409, "CANCELLED tidak boleh mulai dikerjakan");
  });

  await test("Status pengerjaan umum: Confirmed → Sedang dikerjakan → Selesai, tanpa langkah lain", async () => {
    const created = await createBooking(motos[0].motorcycleId, "anak-elang-jakarta", "general-service", addDays(today, 6), "10:00");
    const id = created.json.booking.id;
    assert((await patchAsAdmin(id, "anak-elang-jakarta", { status: "IN_PROGRESS" })).status === 409, "PENDING tidak boleh langsung dikerjakan");
    assert((await patchAsAdmin(id, "anak-elang-jakarta", { status: "COMPLETED" })).status === 409, "PENDING tidak boleh langsung selesai");
    assert((await patchAsAdmin(id, "anak-elang-jakarta", { status: "CONFIRMED" })).status === 200, "konfirmasi gagal");
    assert((await patchAsAdmin(id, "anak-elang-jakarta", { status: "COMPLETED" })).status === 409, "CONFIRMED tidak boleh langsung selesai");
    const started = await patchAsAdmin(id, "anak-elang-jakarta", { status: "IN_PROGRESS" });
    assert(started.status === 200 && started.json.booking.status === "IN_PROGRESS" && started.json.booking.startedAt, "mulai dikerjakan gagal");
    assert((await patchAsAdmin(id, "anak-elang-jakarta", { status: "PENDING" })).status === 409, "IN_PROGRESS tidak boleh kembali PENDING");
    assert((await patchAsAdmin(id, "anak-elang-jakarta", { status: "CANCELLED", reason: "Batal" })).status === 409, "IN_PROGRESS tidak boleh dibatalkan");
    const done = await patchAsAdmin(id, "anak-elang-jakarta", { status: "COMPLETED" });
    assert(done.status === 200 && done.json.booking.status === "COMPLETED" && done.json.booking.completedAt, "tandai selesai gagal");
    assert((await patchAsAdmin(id, "anak-elang-jakarta", { status: "IN_PROGRESS" })).status === 409, "COMPLETED harus final");
    const bay = await api(`/api/dealers/anak-elang-jakarta/availability?date=${addDays(today, 6)}`);
    assert(bay.status === 200, "availability gagal setelah selesai");
  });

  await test("Dealer non-resmi tidak tampil di /api/dealers dan booking ditolak", async () => {
    await prisma.dealer.update({ where: { id: "sarana-bali" }, data: { isOfficial: false } });
    const list = await api("/api/dealers");
    const attempt = await createBooking(motos[3].motorcycleId, "sarana-bali", "diagnostic", addDays(today, 9), "10:00");
    await prisma.dealer.update({ where: { id: "sarana-bali" }, data: { isOfficial: true } });
    assert(list.json.dealers.length === 5 && !list.json.dealers.some((d) => d.id === "sarana-bali"), "dealer non-resmi masih tampil");
    assert(attempt.status === 422, `booking di dealer non-resmi harus 422, dapat ${attempt.status}`);
  });

  console.log(`\n${passed} lulus, ${failed} gagal.`);
  if (failed > 0) {
    console.log("\nDetail kegagalan:");
    for (const f of failures) console.log(`- ${f.name}: ${f.error}`);
    process.exitCode = 1;
  }
}

main()
  .catch((error) => {
    console.error("Smoke test error:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
