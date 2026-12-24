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
const SLOT_TIMES = ["09:00", "11:00", "13:00", "15:00", "17:00"];
const timeToMinutes = (t) => {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + (m || 0);
};
function nowJakartaMinutes() {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  return Number(parts.find((p) => p.type === "hour")?.value ?? "0") * 60 + Number(parts.find((p) => p.type === "minute")?.value ?? "0");
}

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
  const otherCookieHeader = secondLogin.setCookie.find((c) => c.startsWith("hd_rider_session=")) || "";
  const otherRiderCookie = otherCookieHeader.split(";")[0];

  const stamp = String(Date.now()).slice(-6);
  const motos = [];
  for (let i = 0; i < 10; i++) motos.push(await createTestMoto(Number(`${stamp.slice(-3)}${i}`)));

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
    assert(dealers.json.dealers.every((d) => d.slotCapacity === 4), "kuota semua dealer harus diratakan 4 per gelombang");
    assert(dealers.json.dealers.every((d) => typeof d.timezone === "string" && typeof d.zoneLabel === "string"), "zona waktu dealer tidak lengkap");
    const baliDealer = dealers.json.dealers.find((d) => d.id === "sarana-bali");
    assert(baliDealer.timezone === "Asia/Makassar" && baliDealer.zoneLabel === "WITA", `Bali harus WITA, dapat ${baliDealer.timezone}/${baliDealer.zoneLabel}`);
    assert(dealers.json.dealers.filter((d) => d.id !== "sarana-bali").every((d) => d.timezone === "Asia/Jakarta" && d.zoneLabel === "WIB"), "dealer Jawa harus WIB");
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
    const unknownVin = await api("/api/motorcycles", { method: "POST", body: { vin: "1HD1ZZZ19NB111111", plateNumber: "Z 1111 UNK", model: "Isian Manual", year: 2023, mileage: 0, sourceType: "ATP" } });
    assert(unknownVin.status === 422 && unknownVin.json.errors.vin, "VIN di luar katalog harus 422 dan tidak bisa diisi model manual");
    const noPlate = await api("/api/motorcycles", { method: "POST", body: { vin: "1HD1KBM19NB222222", model: "Street Glide", year: 2023, mileage: 0, sourceType: "ATP" } });
    assert(noPlate.status === 422 && noPlate.json.errors.plateNumber, "nomor polisi wajib diisi (422)");
  });

  await test("Admin: PIN, scoping dealer, KPI dashboard 5 status tanpa approval/teknisi", async () => {
    assert((await api("/api/admin/verify", { method: "POST", body: { pin: "0000", dealerId: "indomobil-jakarta" } })).status === 401, "PIN salah harus 401");
    assert((await api("/api/admin/verify", { method: "POST", body: { pin: PIN, dealerId: "indomobil-jakarta" } })).status === 200, "PIN benar gagal");
    const verifyBali = await api("/api/admin/verify", { method: "POST", body: { pin: PIN, dealerId: "sarana-bali" } });
    assert(verifyBali.status === 200 && verifyBali.json.dealer.timezone === "Asia/Makassar", "verify admin Bali harus mengembalikan zona WITA");
    const dash = await api("/api/admin/dashboard?dealerId=indomobil-jakarta", { headers: adminHeaders("indomobil-jakarta") });
    assert(dash.status === 200, `dashboard ${dash.status}`);
    assert(dash.json.dealer.timezone === "Asia/Jakarta" && dash.json.dealer.zoneLabel === "WIB", "zona dashboard admin tidak sesuai");
    for (const key of ["totalBookings", "usedSlotsNow", "slotCapacity", "remainingSlotsNow", "totalSlotsToday", "remainingSlotsToday", "confirmedToday", "inProgress", "completed", "cancelled"]) assert(typeof dash.json.kpis[key] === "number", `KPI ${key} hilang`);
    assert("currentWave" in dash.json.kpis, "KPI currentWave hilang");
    for (const old of ["waitingParts", "maxAgingDays", "waitingApproval", "pendingApprovalValue", "readyForPickup", "usedBaysToday", "totalBays", "remainingBaysToday", "peakUsedSlotsToday", "pendingConfirmation", "pendingToday"]) assert(!(old in dash.json.kpis), `KPI lama ${old} masih ada`);
    assert(dash.json.bookings.every((b) => !("workOrder" in b) && !("approval" in b)), "relasi work order masih ada di booking");
    assert((await api("/api/admin/dashboard?dealerId=indomobil-jakarta")).status === 401, "tanpa PIN harus 401");
    assert((await api("/api/admin/dashboard?dealerId=indomobil-jakarta", { headers: adminHeaders("sarana-bali") })).status === 403, "dealer lain harus 403");
  });

  const plazaDate = addDays(today, 8);
  const bookings = [];
  let availabilityRes = null;
  let riderCancelTargetId = null;

  await test("Gelombang 09/11/13/15/17 mengikuti jam buka; 4 slot per gelombang dan penuh ditolak 409", async () => {
    const siliwangi = await api(`/api/dealers/siliwangi-bandung/availability?date=${addDays(today, 8)}&serviceId=diagnostic`);
    assert(JSON.stringify(siliwangi.json.slots.map((s) => s.time)) === JSON.stringify(["09:00", "11:00", "13:00", "15:00"]), `gelombang Siliwangi salah: ${JSON.stringify(siliwangi.json.slots.map((s) => s.time))}`);
    const sarana = await api(`/api/dealers/sarana-bali/availability?date=${addDays(today, 8)}&serviceId=diagnostic`);
    assert(JSON.stringify(sarana.json.slots.map((s) => s.time)) === JSON.stringify(["09:00", "11:00", "13:00", "15:00", "17:00"]), "Sarana Bali (tutup 18:00) harus punya gelombang 17:00");

    const first = await api(`/api/dealers/plaza-surabaya/availability?date=${plazaDate}&serviceId=diagnostic`);
    assert(first.status === 200 && first.json.durationMinutes === 60, `availability gagal: ${first.status}`);
    assert(first.json.slotCapacity === 4, "kuota per gelombang harus 4");
    const slotTimes = first.json.slots.map((s) => s.time);
    assert(slotTimes.every((t) => ["09:00", "11:00", "13:00", "15:00", "17:00"].includes(t)), `jam di luar gelombang: ${JSON.stringify(slotTimes)}`);
    assert(!slotTimes.includes("17:00"), "Plaza Surabaya tutup <=17:00 sehingga gelombang 17:00 tidak boleh tampil");
    const slot09 = first.json.slots.find((s) => s.time === "09:00");
    assert(slot09 && slot09.remaining === 4 && slot09.available === true, "gelombang 09:00 awal harus sisa 4 slot");

    const notWave = await createBooking(motos[0].motorcycleId, "plaza-surabaya", "diagnostic", plazaDate, "10:00");
    assert(notWave.status === 422 && notWave.json.field === "timeSlot", `jam 10:00 bukan gelombang harus 422, dapat ${notWave.status}`);

    for (let i = 0; i < 4; i++) {
      const res = await createBooking(motos[i].motorcycleId, "plaza-surabaya", "diagnostic", plazaDate, "09:00");
      assert(res.status === 201, `booking ke-${i + 1} gagal: ${res.status} ${JSON.stringify(res.json)}`);
      assert(res.json.status === "CONFIRMED" && res.json.booking.status === "CONFIRMED", `status awal harus CONFIRMED, dapat ${res.json.status}`);
      assert(res.json.booking.confirmedAt, "confirmedAt harus terisi otomatis");
      assert(typeof res.json.booking.checkinToken === "string" && res.json.booking.checkinToken.length >= 16, "checkinToken harus dibuat");
      assert(res.json.booking.durationMinutes === 60, "durasi servis harus tersimpan di booking");
      assert(res.json.booking.estimatedTotal === 350000, "estimasi harus sama dengan harga paket");
      bookings.push(res.json.booking);
    }

    availabilityRes = await api(`/api/dealers/plaza-surabaya/availability?date=${plazaDate}&serviceId=diagnostic`);
    const slotAfter = availabilityRes.json.slots.find((s) => s.time === "09:00");
    assert(slotAfter.booked === 4 && slotAfter.remaining === 0 && slotAfter.available === false, "booking CONFIRMED harus langsung memenuhi kuota gelombang");
    assert(availabilityRes.json.maxWaveUsed === 4, "pemakaian gelombang maksimum harus 4");
    assert(availabilityRes.json.confirmedBookings === 4 && availabilityRes.json.activeBookings === 4, "hitungan booking CONFIRMED tidak sesuai");
    assert(!("pendingBookings" in availabilityRes.json), "field pendingBookings seharusnya sudah dihapus");

    const rejected = await createBooking(motos[5].motorcycleId, "plaza-surabaya", "diagnostic", plazaDate, "09:00");
    assert(rejected.status === 409, `booking saat gelombang penuh harus 409, dapat ${rejected.status}`);
    assert((await api("/api/bookings")).json.bookings.some((b) => b.motorcycle.id === motos[5].motorcycleId && b.date === plazaDate) === false, "booking yang ditolak tidak boleh tersimpan");

    // Satu motor hanya boleh punya satu booking aktif, lintas tanggal & gelombang.
    const lockedOtherDate = await createBooking(motos[0].motorcycleId, "plaza-surabaya", "diagnostic", addDays(today, 9), "11:00");
    assert(lockedOtherDate.status === 409 && lockedOtherDate.json.field === "motorcycleId", `motor dengan booking aktif harus ditolak 409 di tanggal lain, dapat ${lockedOtherDate.status}`);
    const lockedOtherSlot = await createBooking(motos[0].motorcycleId, "plaza-surabaya", "diagnostic", plazaDate, "11:00");
    assert(lockedOtherSlot.status === 409 && lockedOtherSlot.json.field === "motorcycleId", "motor dengan booking aktif harus ditolak 409 di gelombang lain");

    const slot11 = availabilityRes.json.slots.find((s) => s.time === "11:00");
    assert(slot11 && slot11.remaining === 4 && slot11.available === true, "gelombang 11:00 harus tetap punya kuota terpisah");
    const nextWave = await createBooking(motos[5].motorcycleId, "plaza-surabaya", "diagnostic", plazaDate, "11:00");
    assert(nextWave.status === 201 && nextWave.json.booking.status === "CONFIRMED", "booking di gelombang berikutnya harus berhasil & langsung CONFIRMED");

    const lateAtSiliwangi = await createBooking(motos[6].motorcycleId, "siliwangi-bandung", "diagnostic", addDays(today, 9), "17:00");
    assert(lateAtSiliwangi.status === 422, `gelombang 17:00 di dealer tutup 17:00 harus 422, dapat ${lateAtSiliwangi.status}`);
  });

  await test("PENDING dihapus; CANCELLED wajib alasan & melepas slot; scan QR check-in → Sedang dikerjakan", async () => {
    assert((await patchAsAdmin(bookings[0].id, "plaza-surabaya", { status: "PENDING", reason: "x" })).status === 409, "status PENDING harus ditolak 409");
    assert((await patchAsAdmin(bookings[0].id, "plaza-surabaya", { status: "CONFIRMED" })).status === 409, "target CONFIRMED tidak lagi didukung");

    assert((await patchAsAdmin(bookings[1].id, "plaza-surabaya", { status: "CANCELLED" })).status === 422, "cancel tanpa alasan harus 422");
    const cancelling = await patchAsAdmin(bookings[1].id, "plaza-surabaya", { status: "CANCELLED", reason: "Suku cadang tidak tersedia di dealer." });
    assert(cancelling.status === 200 && cancelling.json.booking.status === "CANCELLED" && cancelling.json.booking.cancelledAt, "cancel booking gagal");
    assert(cancelling.json.booking.statusReason === "Suku cadang tidak tersedia di dealer.", "alasan cancel tidak tersimpan");

    const motosAfterCancel = (await api("/api/motorcycles")).json.motorcycles;
    const freedMoto = motosAfterCancel.find((m) => m.id === motos[1].motorcycleId);
    assert(freedMoto.activeBookings === 0 && freedMoto.nextBooking === null, "booking CANCELLED tidak boleh dihitung sebagai booking aktif motor");

    let avail = await api(`/api/dealers/plaza-surabaya/availability?date=${plazaDate}&serviceId=diagnostic`);
    assert(avail.json.slots.find((s) => s.time === "09:00").remaining === 1, "cancel harus melepas 1 slot pada gelombangnya");
    const refill = await createBooking(motos[6].motorcycleId, "plaza-surabaya", "diagnostic", plazaDate, "09:00");
    assert(refill.status === 201 && refill.json.booking.status === "CONFIRMED", "slot yang dilepas harus bisa dipesan lagi");
    const freedRebook = await createBooking(motos[1].motorcycleId, "plaza-surabaya", "diagnostic", addDays(today, 9), "11:00");
    assert(freedRebook.status === 201, `motor yang bookingnya dibatalkan harus bisa booking lagi, dapat ${freedRebook.status}`);
    riderCancelTargetId = freedRebook.json.booking.id;
    assert((await patchAsAdmin(bookings[1].id, "plaza-surabaya", { status: "IN_PROGRESS" })).status === 409, "CANCELLED tidak boleh mulai dikerjakan");

    const plazaHdr = adminHeaders("plaza-surabaya");
    const malformed = await api("/api/admin/check-in", { method: "POST", headers: plazaHdr, body: { qr: "BUKAN-QR" } });
    assert(malformed.status === 400, `QR rusak harus 400, dapat ${malformed.status}`);
    const wrongToken = await api("/api/admin/check-in", { method: "POST", headers: plazaHdr, body: { qr: `HDCHK1:${bookings[0].code}:token-salah` } });
    assert(wrongToken.status === 404, `token salah harus 404, dapat ${wrongToken.status}`);
    const wrongDealer = await api("/api/admin/check-in", {
      method: "POST",
      headers: adminHeaders("sarana-bali"),
      body: { qr: `HDCHK1:${bookings[3].code}:${bookings[3].checkinToken}` },
    });
    assert(wrongDealer.status === 403, `QR dealer lain harus 403, dapat ${wrongDealer.status}`);
    const cancelledScan = await api("/api/admin/check-in", {
      method: "POST",
      headers: plazaHdr,
      body: { qr: `HDCHK1:${bookings[1].code}:${bookings[1].checkinToken}` },
    });
    assert(cancelledScan.status === 409, `booking CANCELLED tidak boleh check-in, dapat ${cancelledScan.status}`);

    // Mulai dikerjakan harus ditolak sebelum QR check-in diverifikasi.
    const startBeforeCheckin = await patchAsAdmin(bookings[0].id, "plaza-surabaya", { status: "IN_PROGRESS" });
    assert(startBeforeCheckin.status === 409 && startBeforeCheckin.json.field === "checkin", `mulai tanpa check-in harus 409 field checkin, dapat ${startBeforeCheckin.status}`);

    const scanOk = await api("/api/admin/check-in", {
      method: "POST",
      headers: plazaHdr,
      body: { qr: `HDCHK1:${bookings[0].code}:${bookings[0].checkinToken}` },
    });
    assert(scanOk.status === 200 && scanOk.json.booking.status === "CONFIRMED" && scanOk.json.booking.checkedInAt, `scan QR check-in harus mengisi checkedInAt & tetap CONFIRMED: ${scanOk.status} ${JSON.stringify(scanOk.json)}`);
    assert(!scanOk.json.booking.startedAt, "scan QR tidak boleh langsung mengisi startedAt");
    assert((await api("/api/admin/check-in", {
      method: "POST",
      headers: plazaHdr,
      body: { qr: `HDCHK1:${bookings[0].code}:${bookings[0].checkinToken}` },
    })).status === 409, "scan QR kedua harus 409");
    const startedAfterCheckin = await patchAsAdmin(bookings[0].id, "plaza-surabaya", { status: "IN_PROGRESS" });
    assert(startedAfterCheckin.status === 200 && startedAfterCheckin.json.booking.status === "IN_PROGRESS" && startedAfterCheckin.json.booking.startedAt, "mulai dikerjakan setelah check-in gagal");
    assert((await patchAsAdmin(bookings[0].id, "plaza-surabaya", { status: "CANCELLED", reason: "Batal" })).status === 409, "IN_PROGRESS tidak boleh dibatalkan");

    const manualBeforeStart = await patchAsAdmin(bookings[2].id, "plaza-surabaya", { status: "IN_PROGRESS" });
    assert(manualBeforeStart.status === 409 && manualBeforeStart.json.field === "checkin", "mulai manual tanpa check-in harus ditolak");
    const manualOk = await api("/api/admin/check-in", { method: "POST", headers: plazaHdr, body: { code: bookings[2].code } });
    assert(manualOk.status === 200 && manualOk.json.booking.status === "CONFIRMED" && manualOk.json.booking.checkedInAt, `check-in manual kode booking gagal: ${manualOk.status}`);
    const manualStarted = await patchAsAdmin(bookings[2].id, "plaza-surabaya", { status: "IN_PROGRESS" });
    assert(manualStarted.status === 200 && manualStarted.json.booking.status === "IN_PROGRESS", "mulai manual setelah check-in gagal");

    avail = await api(`/api/dealers/plaza-surabaya/availability?date=${plazaDate}&serviceId=diagnostic`);
    assert(avail.json.slots.find((s) => s.time === "09:00").booked === 4 && avail.json.slots.find((s) => s.time === "09:00").remaining === 0, "slot tetap terpakai setelah check-in");
  });

  await test("Rider dapat membatalkan booking CONFIRMED miliknya; ditolak bila IN_PROGRESS atau milik rider lain", async () => {
    assert(riderCancelTargetId, "target booking rider tidak tersedia");
    assert((await api(`/api/bookings/${riderCancelTargetId}`, { method: "PATCH", noAuth: true, body: { status: "CANCELLED" } })).status === 401, "tanpa sesi harus 401");

    const savedCookie = riderCookie;
    riderCookie = otherRiderCookie;
    const otherRider = await api(`/api/bookings/${bookings[3].id}`, { method: "PATCH", body: { status: "CANCELLED", reason: "Coba batalkan milik orang lain." } });
    riderCookie = savedCookie;
    assert([401, 403].includes(otherRider.status), `rider lain tidak boleh membatalkan booking, dapat ${otherRider.status}`);

    const notCancel = await api(`/api/bookings/${bookings[3].id}`, { method: "PATCH", body: { status: "IN_PROGRESS" } });
    assert(notCancel.status === 403, `rider tidak boleh mengubah status selain CANCELLED, dapat ${notCancel.status}`);

    const cancelOwn = await api(`/api/bookings/${riderCancelTargetId}`, { method: "PATCH", body: { status: "CANCELLED", reason: "Salah pilih jadwal servis." } });
    assert(cancelOwn.status === 200 && cancelOwn.json.booking.status === "CANCELLED" && cancelOwn.json.booking.cancelledAt, `rider gagal membatalkan booking: ${cancelOwn.status} ${JSON.stringify(cancelOwn.json)}`);
    assert(cancelOwn.json.booking.statusReason === "Salah pilih jadwal servis.", "alasan pembatalan rider tidak tersimpan");
    const cancelAgain = await api(`/api/bookings/${riderCancelTargetId}`, { method: "PATCH", body: { status: "CANCELLED", reason: "Lagi." } });
    assert(cancelAgain.status === 409, "booking CANCELLED tidak bisa dibatalkan ulang");

    const cancelStarted = await api(`/api/bookings/${bookings[0].id}`, { method: "PATCH", body: { status: "CANCELLED", reason: "Salah." } });
    assert(cancelStarted.status === 409, "rider tidak boleh membatalkan booking yang sudah IN_PROGRESS");
  });

  await test("Admin: ketersediaan slot 7 hari ke depan menghitung kuota per gelombang", async () => {
    const range = await api("/api/admin/availability?dealerId=plaza-surabaya&from=" + plazaDate + "&days=7&serviceId=diagnostic", { headers: adminHeaders("plaza-surabaya") });
    assert(range.status === 200 && range.json.dates.length === 7, `range availability gagal: ${range.status}`);
    const day = range.json.dates[0];
    assert(day.date === plazaDate && day.slotCapacity === 4, "data tanggal pertama tidak sesuai");
    assert(!("pendingBookings" in day), "pendingBookings seharusnya tidak ada di ringkasan admin");
    assert(day.confirmedBookings === 3 && day.inProgressBookings === 2 && day.activeBookings === 5, `komposisi status salah: ${JSON.stringify({ c: day.confirmedBookings, p: day.inProgressBookings, a: day.activeBookings })}`);
    assert(day.maxWaveUsed === 4 && day.remainingSlots === day.totalSlots - 5, "pemakaian/sisa slot harian tidak sesuai");
    const slot09 = day.slots.find((s) => s.time === "09:00");
    const slot11 = day.slots.find((s) => s.time === "11:00");
    assert(slot09 && slot09.booked === 4 && slot09.available === false, "gelombang 09:00 di ringkasan admin harus penuh");
    assert(slot11 && slot11.booked === 1 && slot11.available === true && slot11.remaining === 3, "gelombang 11:00 di ringkasan admin harus terpakai 1/4");
    assert((await api("/api/admin/availability?dealerId=plaza-surabaya&days=7")).status === 401, "tanpa PIN harus 401");
    assert((await api("/api/admin/availability?dealerId=plaza-surabaya&days=7", { headers: adminHeaders("sarana-bali") })).status === 403, "dealer lain harus 403");
  });

  await test("Gelombang tetap & durasi informasi; Status Confirmed → Sedang dikerjakan → Selesai", async () => {
    const targetDate = addDays(today, 6);
    const availGeneral = await api(`/api/dealers/anak-elang-jakarta/availability?date=${targetDate}&serviceId=general-service`);
    assert(availGeneral.json.durationMinutes === 120, "durasi general-service harus 120 menit");
    assert(availGeneral.json.slots.some((s) => s.time === "11:00"), "gelombang 11:00 harus tersedia");
    assert(!availGeneral.json.slots.some((s) => s.time === "17:00"), "Anak Elang tutup <=17:00 sehingga 17:00 tidak tampil");
    const tooLate = await createBooking(motos[7].motorcycleId, "anak-elang-jakarta", "general-service", targetDate, "16:00");
    assert(tooLate.status === 422 && tooLate.json.field === "timeSlot", `jam di luar gelombang harus 422, dapat ${tooLate.status}`);

    const created = await createBooking(motos[7].motorcycleId, "anak-elang-jakarta", "general-service", targetDate, "11:00");
    assert(created.status === 201, `booking layanan 120 menit gagal: ${created.status} ${JSON.stringify(created.json)}`);
    assert(created.json.booking.status === "CONFIRMED" && created.json.booking.confirmedAt, "booking baru harus langsung CONFIRMED");
    const id = created.json.booking.id;
    const lockedWhileConfirmed = await createBooking(motos[7].motorcycleId, "anak-elang-jakarta", "diagnostic", addDays(today, 7), "13:00");
    assert(lockedWhileConfirmed.status === 409, `motor yang sedang CONFIRMED harus terkunci, dapat ${lockedWhileConfirmed.status}`);
    assert((await patchAsAdmin(id, "anak-elang-jakarta", { status: "COMPLETED" })).status === 409, "CONFIRMED tidak boleh langsung selesai");
    const noCheckin = await patchAsAdmin(id, "anak-elang-jakarta", { status: "IN_PROGRESS" });
    assert(noCheckin.status === 409 && noCheckin.json.field === "checkin", "mulai dikerjakan tanpa check-in harus 409");
    const checkinCreated = await api("/api/admin/check-in", {
      method: "POST",
      headers: adminHeaders("anak-elang-jakarta"),
      body: { qr: `HDCHK1:${created.json.booking.code}:${created.json.booking.checkinToken}` },
    });
    assert(checkinCreated.status === 200 && checkinCreated.json.booking.status === "CONFIRMED" && checkinCreated.json.booking.checkedInAt, "check-in QR booking layanan 120 menit gagal");
    const started = await patchAsAdmin(id, "anak-elang-jakarta", { status: "IN_PROGRESS" });
    assert(started.status === 200 && started.json.booking.status === "IN_PROGRESS" && started.json.booking.startedAt, "mulai dikerjakan gagal");
    assert((await patchAsAdmin(id, "anak-elang-jakarta", { status: "PENDING" })).status === 409, "IN_PROGRESS tidak boleh kembali PENDING");
    assert((await patchAsAdmin(id, "anak-elang-jakarta", { status: "CANCELLED", reason: "Batal" })).status === 409, "IN_PROGRESS tidak boleh dibatalkan");
    const done = await patchAsAdmin(id, "anak-elang-jakarta", { status: "COMPLETED" });
    assert(done.status === 200 && done.json.booking.status === "COMPLETED" && done.json.booking.completedAt, "tandai selesai gagal");
    assert((await patchAsAdmin(id, "anak-elang-jakarta", { status: "IN_PROGRESS" })).status === 409, "COMPLETED harus final");
    const afterDone = await api(`/api/dealers/anak-elang-jakarta/availability?date=${targetDate}&serviceId=general-service`);
    assert(afterDone.status === 200 && afterDone.json.activeBookings === 0, "booking selesai tidak boleh lagi memakai slot");
    const rebookAfterDone = await createBooking(motos[7].motorcycleId, "anak-elang-jakarta", "diagnostic", addDays(today, 7), "13:00");
    assert(rebookAfterDone.status === 201, `motor harus bisa booking lagi setelah COMPLETED, dapat ${rebookAfterDone.status}`);
  });

  await test("Cutoff realtime tanpa toleransi: gelombang hari ini yang sudah lewat disembunyikan & ditolak 409", async () => {
    const nowMinutes = nowJakartaMinutes();
    const availToday = await api(`/api/dealers/plaza-surabaya/availability?date=${today}&serviceId=diagnostic`);
    assert(availToday.status === 200, `availability hari ini gagal: ${availToday.status}`);
    assert(availToday.json.timezone === "Asia/Jakarta" && availToday.json.zoneLabel === "WIB", "availability Plaza harus WIB");
    const baliToday = await api(`/api/dealers/sarana-bali/availability?date=${today}&serviceId=diagnostic`);
    assert(baliToday.json.timezone === "Asia/Makassar" && baliToday.json.zoneLabel === "WITA", "availability Bali harus WITA");
    const visibleTimes = availToday.json.slots.map((s) => s.time);
    assert(visibleTimes.every((t) => timeToMinutes(t) > nowMinutes), `masih ada gelombang lewat yang tampil: ${JSON.stringify(visibleTimes)} pada menit ${nowMinutes}`);

    const pastWaves = SLOT_TIMES.filter((t) => timeToMinutes(t) <= nowMinutes);
    for (const t of pastWaves) {
      assert(!visibleTimes.includes(t), `gelombang ${t} yang sudah lewat tidak boleh tampil di availability rider`);
      const attempt = await createBooking(motos[9].motorcycleId, "plaza-surabaya", "diagnostic", today, t);
      assert(attempt.status === 409 && attempt.json.field === "timeSlot", `booking gelombang lewat ${t} harus 409 field timeSlot, dapat ${attempt.status} ${JSON.stringify(attempt.json)}`);
    }

    const adminToday = await api(`/api/admin/availability?dealerId=plaza-surabaya&from=${today}&days=1&serviceId=diagnostic`, { headers: adminHeaders("plaza-surabaya") });
    const adminTimes = adminToday.json.dates[0].slots.map((s) => s.time);
    assert(adminTimes.length >= visibleTimes.length, "admin harus tetap melihat gelombang hari ini (termasuk yang lewat)");
    assert(visibleTimes.every((t) => adminTimes.includes(t)), "gelombang yang masih tersedia harus ada di admin");
    if (pastWaves.length > 0) {
      assert(adminTimes.some((t) => pastWaves.includes(t)), "admin tetap harus melihat gelombang hari ini yang sudah lewat untuk laporan");
    }

    const tomorrowAvail = await api(`/api/dealers/plaza-surabaya/availability?date=${addDays(today, 1)}&serviceId=diagnostic`);
    assert(tomorrowAvail.json.slots.some((s) => s.time === "09:00"), "tanggal besok harus tetap menampilkan gelombang 09:00");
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
