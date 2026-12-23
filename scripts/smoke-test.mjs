/**
 * Smoke test API end-to-end — H-D Service Hub Indonesia (mode fokus booking servis).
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

async function createTestMoto(suffix) {
  const vin = `1HD1ZZZ19NB${String(suffix).padStart(6, "0")}`.slice(0, 17);
  const plate = `Z ${String(suffix).padStart(4, "0")} TST`;
  const res = await api("/api/motorcycles", {
    method: "POST",
    body: { vin, plateNumber: plate, model: "Test Bike", year: 2023, mileage: 1000, sourceType: "ATP" },
  });
  assert(res.status === 201, `gagal membuat motor uji: ${res.status} ${JSON.stringify(res.json)}`);
  return { motorcycleId: res.json.motorcycle.id, vin, plate };
}

async function createBooking(motorcycleId, dealerId, serviceId, date, timeSlot) {
  return api("/api/bookings", { method: "POST", body: { motorcycleId, dealerId, serviceId, date, timeSlot } });
}

async function patchAsAdmin(id, dealerId, body) {
  return api(`/api/bookings/${id}`, { method: "PATCH", headers: adminHeaders(dealerId), body });
}

async function main() {
  console.log(`\nH-D Service Hub smoke test (mode booking) @ ${BASE}\n`);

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
    const me = await api("/api/auth/rider/me");
    assert(me.status === 200 && me.json.rider.email === "raka@hdservice.id", "sesi /me tidak sesuai");
    assert((await api("/api/motorcycles", { noAuth: true })).status === 401, "GET motor tanpa sesi harus 401");
    assert((await api("/api/bookings", { noAuth: true })).status === 401, "GET booking tanpa sesi harus 401");
    assert((await api("/api/motorcycles/lookup", { method: "POST", noAuth: true, body: { vin: "1HD1KBM13PB612345" } })).status === 401, "lookup tanpa sesi harus 401");
  });

  await test("Lokasi tempat tinggal rider: validasi area, butuh sesi, tersimpan untuk rekomendasi dealer", async () => {
    assert((await api("/api/rider/location", { method: "PATCH", noAuth: true, body: { areaId: "bandung" } })).status === 401, "tanpa sesi harus 401");
    const invalid = await api("/api/rider/location", { method: "PATCH", body: { areaId: "kota-fiktif" } });
    assert(invalid.status === 422, `area tidak dikenal harus 422, dapat ${invalid.status}`);
    const moved = await api("/api/rider/location", { method: "PATCH", body: { areaId: "bandung" } });
    assert(moved.status === 200 && moved.json.rider.homeCity === "Bandung", "gagal menyimpan lokasi Bandung");
    const me = await api("/api/auth/rider/me");
    assert(me.json.rider.homeCity === "Bandung", "lokasi baru tidak terbaca di /me");
    const back = await api("/api/rider/location", { method: "PATCH", body: { areaId: "jakarta-selatan" } });
    assert(back.status === 200 && back.json.rider.homeCity === "Jakarta Selatan", "gagal mengembalikan lokasi");
  });

  await test("Data master: 6 dealer resmi, 5 layanan harga paket, tidak ada API stok/part", async () => {
    const dealers = await api("/api/dealers");
    assert(dealers.status === 200 && dealers.json.dealers.length === 6, `jumlah dealer ${dealers.json.dealers?.length}`);
    assert(dealers.json.dealers.every((d) => d.isOfficial === true && typeof d.latitude === "number" && d.hoursSummary), "data dealer tidak lengkap");
    assert((await api("/api/dealers?island=Bali")).json.dealers.length === 1, "filter pulau gagal");
    assert((await api("/api/services")).json.services.every((s) => typeof s.price === "number" && !("parts" in s)), "layanan masih memuat part");
    assert((await api("/api/parts/availability?partNumber=X&dealerId=indomobil-jakarta")).status === 404, "API parts masih ada");
    assert((await api("/api/admin/stock?dealerId=indomobil-jakarta", { headers: adminHeaders("indomobil-jakarta") })).status === 404, "API stok masih ada");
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
    const dupPlate = await api("/api/motorcycles", { method: "POST", body: { vin: `1HD1ZZZ19NB${stamp}`.slice(0, 17), plateNumber: motos[0].plate.toLowerCase(), model: "Test", year: 2023, mileage: 0, sourceType: "ATP" } });
    assert(dupPlate.status === 409 && dupPlate.json.errors.plateNumber, "plat duplikat harus 409");
    assert((await api("/api/motorcycles", { method: "POST", body: { vin: "1HD1ZZZ19NB111111", model: "Test", year: 2023, mileage: 0, sourceType: "LAIN" } })).status === 422, "sourceType salah harus 422");
  });

  await test("Admin: PIN salah ditolak, scoping dealer, KPI dashboard sesuai mode booking", async () => {
    assert((await api("/api/admin/verify", { method: "POST", body: { pin: "0000", dealerId: "indomobil-jakarta" } })).status === 401, "PIN salah harus 401");
    assert((await api("/api/admin/verify", { method: "POST", body: { pin: PIN, dealerId: "indomobil-jakarta" } })).status === 200, "PIN benar gagal");
    const dash = await api("/api/admin/dashboard?dealerId=indomobil-jakarta", { headers: adminHeaders("indomobil-jakarta") });
    assert(dash.status === 200, `dashboard ${dash.status}`);
    for (const key of ["totalBookings", "usedBaysToday", "totalBays", "pendingConfirmation", "waitingApproval", "readyForPickup"]) assert(typeof dash.json.kpis[key] === "number", `KPI ${key} hilang`);
    assert(!("waitingParts" in dash.json.kpis) && !("maxAgingDays" in dash.json.kpis), "KPI stok lama masih ada");
    assert((await api("/api/admin/dashboard?dealerId=indomobil-jakarta")).status === 401, "tanpa PIN harus 401");
    assert((await api("/api/admin/dashboard?dealerId=indomobil-jakarta", { headers: adminHeaders("sarana-bali") })).status === 403, "dealer lain harus 403");
  });

  // ---------- Booking baru: PENDING, tidak memakai bay, keputusan admin ----------
  const plazaDate = today;
  const plazaBefore = await api(`/api/dealers/plaza-surabaya/availability?date=${plazaDate}`);
  const bookings = [];

  await test("Booking baru selalu PENDING, belum memakai bay, dan tidak mengunci slot", async () => {
    const remainingBefore = plazaBefore.json.remainingBays;
    assert(remainingBefore >= 3, `butuh sisa bay >= 3 untuk tes, dapat ${remainingBefore}`);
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

  await test("Admin: Pending → Confirmed memakai bay; konfirmasi ditolak 409 saat bay penuh", async () => {
    const before = await api(`/api/dealers/plaza-surabaya/availability?date=${plazaDate}`);
    assert(before.json.remainingBays >= 3, "butuh minimal 3 bay tersisa");
    const first = await patchAsAdmin(bookings[0].id, "plaza-surabaya", { status: "CONFIRMED" });
    assert(first.status === 200 && first.json.booking.status === "CONFIRMED" && first.json.booking.confirmedAt, "konfirmasi pertama gagal");
    // CONFIRMED → PENDING melepas bay, lalu konfirmasi ulang.
    const toPending = await patchAsAdmin(bookings[0].id, "plaza-surabaya", { status: "PENDING", reason: "Menunggu konfirmasi ketersediaan suku cadang." });
    assert(toPending.status === 200 && toPending.json.booking.status === "PENDING" && toPending.json.booking.confirmedAt === null, "CONFIRMED → PENDING gagal");
    const bayAfterPending = await api(`/api/dealers/plaza-surabaya/availability?date=${plazaDate}`);
    assert(bayAfterPending.json.remainingBays === before.json.remainingBays, "PENDING harus melepas bay");
    assert((await patchAsAdmin(bookings[0].id, "plaza-surabaya", { status: "CONFIRMED" })).status === 200, "konfirmasi ulang gagal");
    assert((await patchAsAdmin(bookings[1].id, "plaza-surabaya", { status: "CONFIRMED" })).status === 200, "konfirmasi kedua gagal");
    assert((await patchAsAdmin(bookings[2].id, "plaza-surabaya", { status: "CONFIRMED" })).status === 200, "konfirmasi ketiga gagal");
    const full = await patchAsAdmin(bookings[3].id, "plaza-surabaya", { status: "CONFIRMED" });
    assert(full.status === 409, `konfirmasi saat bay penuh harus 409, dapat ${full.status}`);
    const still = await api(`/api/bookings/${bookings[3].id}`);
    assert(still.json.booking.status === "PENDING", "status harus tetap PENDING setelah konfirmasi gagal");
  });

  await test("Admin: CANCELLED wajib alasan, final, dan melepas bay sehingga PENDING lain bisa dikonfirmasi", async () => {
    const noReason = await patchAsAdmin(bookings[3].id, "plaza-surabaya", { status: "CANCELLED" });
    assert(noReason.status === 422, `cancel tanpa alasan harus 422, dapat ${noReason.status}`);
    const cancelConfirmed = await patchAsAdmin(bookings[1].id, "plaza-surabaya", { status: "CANCELLED", reason: "Suku cadang tidak tersedia di dealer." });
    assert(cancelConfirmed.status === 200 && cancelConfirmed.json.booking.status === "CANCELLED" && cancelConfirmed.json.booking.cancelledAt, "cancel booking CONFIRMED gagal");
    assert(cancelConfirmed.json.booking.statusReason === "Suku cadang tidak tersedia di dealer.", "alasan cancel tidak tersimpan");
    const confirmFourth = await patchAsAdmin(bookings[3].id, "plaza-surabaya", { status: "CONFIRMED" });
    assert(confirmFourth.status === 200 && confirmFourth.json.booking.status === "CONFIRMED", "bay yang dilepas harus bisa dipakai konfirmasi lain");
    assert((await patchAsAdmin(bookings[1].id, "plaza-surabaya", { status: "CONFIRMED" })).status === 409, "booking CANCELLED tidak boleh dikonfirmasi lagi");
    assert((await patchAsAdmin(bookings[1].id, "plaza-surabaya", { status: "CHECKED_IN" })).status === 409, "booking CANCELLED tidak boleh check-in");
  });

  // ---------- Alur work order & approval ----------
  const futureDate = addDays(today, 6);
  let flowBooking;

  await test("Alur work order: Confirmed → Check-in → Diagnosa → Approval rider → QC → Siap → Selesai", async () => {
    const headers = adminHeaders("anak-elang-jakarta");
    const created = await createBooking(motos[0].motorcycleId, "anak-elang-jakarta", "general-service", futureDate, "10:00");
    assert(created.status === 201 && created.json.status === "PENDING", "booking alur gagal dibuat");
    flowBooking = created.json.booking;
    const id = flowBooking.id;
    assert((await patchAsAdmin(id, "anak-elang-jakarta", { status: "COMPLETED" })).status === 409, "PENDING tidak boleh langsung selesai");
    assert((await patchAsAdmin(id, "anak-elang-jakarta", { status: "CHECKED_IN" })).status === 409, "PENDING harus dikonfirmasi dulu");
    assert((await patchAsAdmin(id, "anak-elang-jakarta", { status: "CONFIRMED" })).status === 200, "konfirmasi gagal");
    assert((await patchAsAdmin(id, "anak-elang-jakarta", { status: "COMPLETED" })).status === 409, "lompat status harus 409");
    const checkedIn = await patchAsAdmin(id, "anak-elang-jakarta", { status: "CHECKED_IN" });
    assert(checkedIn.status === 200 && checkedIn.json.booking.workOrder?.status === "CHECKED_IN", "check-in gagal");
    assert((await patchAsAdmin(id, "anak-elang-jakarta", { status: "DIAGNOSING" })).status === 200, "diagnosa gagal");
    const current = await api(`/api/bookings/${id}`);
    assert(current.json.booking.workOrder.status === "DIAGNOSING", "status WO bukan DIAGNOSING");
    const woId = current.json.booking.workOrder.id;
    assert((await patchAsAdmin(id, "anak-elang-jakarta", { status: "WAITING_APPROVAL" })).status === 409, "approval tanpa item harus 409");
    const addJasa = await api(`/api/work-orders/${woId}/estimate-items`, { method: "POST", headers, body: { kind: "JASA", description: "Setel ulang karburator", qty: 1, unitPrice: 300000 } });
    assert(addJasa.status === 201 && addJasa.json.booking.status === "WAITING_APPROVAL", "tambah item tidak mengirim approval");
    const addPart = await api(`/api/work-orders/${woId}/estimate-items`, { method: "POST", headers, body: { kind: "PART", description: "Kampas rem belakang", qty: 1, unitPrice: 685000 } });
    assert(addPart.status === 201 && addPart.json.booking.workOrder.estimateItems.length === 2, "tambah item part gagal");
    const itemId = addPart.json.booking.workOrder.estimateItems[0].id;
    const del = await api(`/api/work-orders/${woId}/estimate-items/${itemId}`, { method: "DELETE", headers });
    assert(del.status === 200 && del.json.booking.workOrder.estimateItems.length === 1, "hapus item gagal");
    const approve = await api(`/api/bookings/${id}/approval`, { method: "POST", body: { decision: "APPROVE" } });
    assert(approve.status === 200 && approve.json.booking.status === "IN_PROGRESS", "approval harus lanjut IN_PROGRESS");
    assert(approve.json.booking.workOrder.additionalEstimateStatus === "APPROVED", "estimateStatus harus APPROVED");
    assert((await api(`/api/bookings/${id}/approval`, { method: "POST", body: { decision: "REJECT" } })).status === 409, "approval kedua harus 409");
    assert((await patchAsAdmin(id, "anak-elang-jakarta", { status: "DIAGNOSING" })).status === 409, "mundur status harus 409");
    assert((await patchAsAdmin(id, "anak-elang-jakarta", { status: "QC" })).status === 200, "QC gagal");
    assert((await patchAsAdmin(id, "anak-elang-jakarta", { technicianNote: "Selesai QC, siap diambil." })).status === 200, "catatan teknisi gagal");
    assert((await patchAsAdmin(id, "anak-elang-jakarta", { status: "READY_FOR_PICKUP" })).status === 200, "READY gagal");
    const completed = await patchAsAdmin(id, "anak-elang-jakarta", { status: "COMPLETED" });
    assert(completed.status === 200 && completed.json.booking.workOrder.completedAt && completed.json.booking.workOrder.technicianNote === "Selesai QC, siap diambil.", "COMPLETED gagal");
    assert((await patchAsAdmin(id, "anak-elang-jakarta", { status: "QC" })).status === 409, "COMPLETED harus final");
  });

  await test("Pembatalan setelah check-in/diagnosa (sebelum dikerjakan) + tolak estimasi rider", async () => {
    const headers = adminHeaders("anak-elang-jakarta");
    const created = await createBooking(motos[1].motorcycleId, "anak-elang-jakarta", "brake-service", addDays(today, 7), "11:00");
    const id = created.json.booking.id;
    assert((await patchAsAdmin(id, "anak-elang-jakarta", { status: "CONFIRMED" })).status === 200, "konfirmasi gagal");
    assert((await patchAsAdmin(id, "anak-elang-jakarta", { status: "CHECKED_IN" })).status === 200, "check-in gagal");
    assert((await patchAsAdmin(id, "anak-elang-jakarta", { status: "DIAGNOSING" })).status === 200, "diagnosa gagal");
    const cancelled = await patchAsAdmin(id, "anak-elang-jakarta", { status: "CANCELLED", reason: "Kampas rem tidak tersedia setelah diagnosa." });
    assert(cancelled.status === 200 && cancelled.json.booking.status === "CANCELLED", "cancel setelah diagnosa gagal");
    assert(cancelled.json.booking.workOrder.status === "CANCELLED" && cancelled.json.booking.workOrder.events[0].status === "CANCELLED", "event cancel tidak tercatat");
    assert((await patchAsAdmin(id, "anak-elang-jakarta", { status: "IN_PROGRESS" })).status === 409, "booking CANCELLED tidak boleh lanjut dikerjakan");

    // Alur tolak estimasi pada booking lain.
    const second = await createBooking(motos[2].motorcycleId, "anak-elang-jakarta", "brake-service", addDays(today, 8), "11:00");
    const sid = second.json.booking.id;
    assert((await patchAsAdmin(sid, "anak-elang-jakarta", { status: "CONFIRMED" })).status === 200, "konfirmasi booking kedua gagal");
    assert((await patchAsAdmin(sid, "anak-elang-jakarta", { status: "CHECKED_IN" })).status === 200, "check-in booking kedua gagal");
    assert((await patchAsAdmin(sid, "anak-elang-jakarta", { status: "DIAGNOSING" })).status === 200, "diagnosa booking kedua gagal");
    const cur = await api(`/api/bookings/${sid}`);
    const add = await api(`/api/work-orders/${cur.json.booking.workOrder.id}/estimate-items`, { method: "POST", headers, body: { kind: "PART", description: "Kampas rem belakang", qty: 1, unitPrice: 685000 } });
    assert(add.status === 201 && add.json.booking.status === "WAITING_APPROVAL", "estimasi tidak terkirim");
    const reject = await api(`/api/bookings/${sid}/approval`, { method: "POST", body: { decision: "REJECT" } });
    assert(reject.status === 200 && reject.json.booking.status === "IN_PROGRESS" && reject.json.booking.workOrder.additionalEstimateStatus === "REJECTED", "reject gagal");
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
