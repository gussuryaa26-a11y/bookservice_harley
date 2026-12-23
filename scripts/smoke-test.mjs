/**
 * Smoke test API end-to-end untuk H-D Service Hub Indonesia.
 * Jalankan saat dev/prod server aktif dan database sudah di-seed:
 *   BASE_URL=http://localhost:3001 node scripts/smoke-test.mjs
 *
 * PERINGATAN: tes ini MENULIS data uji ke database. Setelah selesai, jalankan
 * `npm run db:seed` untuk mengembalikan data demo ke kondisi bersih.
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const BASE = process.env.BASE_URL || "http://localhost:3001";
const PIN = process.env.ADMIN_PIN || "1234";
const today = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Jakarta",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
}).format(new Date());

function addDays(key, n) {
  const [y, m, d] = key.split("-").map(Number);
  const dt = new Date(y, m - 1, d, 12);
  dt.setDate(dt.getDate() + n);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
}

let passed = 0;
let failed = 0;
const failures = [];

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

let riderCookie = "";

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
    // abaikan respons non-JSON
  }
  const setCookie = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [];
  return { status: res.status, json, setCookie };
}

const adminHeaders = (dealerId) => ({ "x-admin-pin": PIN, "x-dealer-id": dealerId });

async function createTestMoto(suffix, prefix = "1HD1ZZZ1") {
  const vin = `${prefix}9NB${String(suffix).padStart(6, "0")}`.slice(0, 17);
  const plate = `Z ${String(suffix).padStart(4, "0")} TST`;
  const res = await api("/api/motorcycles", {
    method: "POST",
    body: {
      vin,
      plateNumber: plate,
      model: "Test Bike",
      year: 2023,
      mileage: 1000,
      sourceType: "ATP",
    },
  });
  assert(res.status === 201, `gagal membuat motor uji: ${res.status} ${JSON.stringify(res.json)}`);
  return { motorcycleId: res.json.motorcycle.id, vin, plate };
}

async function main() {
  console.log(`\nH-D Service Hub smoke test @ ${BASE}\n`);

  // Login rider demo (Raka) untuk mendapatkan cookie sesi HttpOnly.
  const badLogin = await api("/api/auth/rider/login", { method: "POST", body: { email: "raka@hdservice.id", password: "salah" } });
  const loginRes = await api("/api/auth/rider/login", {
    method: "POST",
    body: { email: "RAKA@hdservice.id ", password: "Raka1234" },
  });
  const setCookieHeader = loginRes.setCookie.find((c) => c.startsWith("hd_rider_session=")) || "";
  riderCookie = setCookieHeader.split(";")[0];
  const secondLogin = await api("/api/auth/rider/login", {
    method: "POST",
    body: { email: "dimas@hdservice.id", password: "Dimas1234" },
  });

  const stamp = String(Date.now()).slice(-6);
  const riders = [];
  for (let i = 0; i < 4; i++) {
    riders.push(await createTestMoto(Number(`${stamp.slice(-3)}${i}`)));
  }

  await test("Autentikasi rider: 2 akun demo, password salah ditolak, cookie HttpOnly, endpoint terlindungi", async () => {
    assert(badLogin.status === 401, `password salah harus 401, dapat ${badLogin.status}`);
    assert(loginRes.status === 200 && loginRes.json.rider?.name === "Raka Pratama", "login Raka gagal");
    assert(setCookieHeader && /HttpOnly/i.test(setCookieHeader) && /SameSite=Lax/i.test(setCookieHeader), "cookie sesi tidak aman");
    assert(secondLogin.status === 200 && secondLogin.json.rider?.name === "Dimas Saputra", "login Dimas gagal");
    const me = await api("/api/auth/rider/me");
    assert(me.status === 200 && me.json.rider.email === "raka@hdservice.id", "sesi /me tidak sesuai");
    assert((await api("/api/motorcycles", { noAuth: true })).status === 401, "GET motor tanpa sesi harus 401");
    assert((await api("/api/bookings", { noAuth: true })).status === 401, "GET booking tanpa sesi harus 401");
    assert(
      (await api("/api/motorcycles/lookup", { method: "POST", noAuth: true, body: { vin: "1HD1KBM13PB612345" } })).status === 401,
      "lookup VIN tanpa sesi harus 401",
    );
  });

  await test("Lokasi tempat tinggal rider: validasi area, butuh sesi, tersimpan untuk rekomendasi dealer", async () => {
    const unauth = await api("/api/rider/location", { method: "PATCH", noAuth: true, body: { areaId: "bandung" } });
    assert(unauth.status === 401, `tanpa sesi harus 401, dapat ${unauth.status}`);
    const invalid = await api("/api/rider/location", { method: "PATCH", body: { areaId: "kota-fiktif" } });
    assert(invalid.status === 422, `area tidak dikenal harus 422, dapat ${invalid.status}`);
    const moved = await api("/api/rider/location", { method: "PATCH", body: { areaId: "bandung" } });
    assert(moved.status === 200 && moved.json.rider.homeAreaId === "bandung" && moved.json.rider.homeCity === "Bandung", "gagal menyimpan lokasi Bandung");
    assert(Math.abs(moved.json.rider.homeLatitude - -6.9175) < 0.0001, "latitude Bandung tidak sesuai");
    const me = await api("/api/auth/rider/me");
    assert(me.json.rider.homeCity === "Bandung", "lokasi baru tidak terbaca di sesi /me");
    const back = await api("/api/rider/location", { method: "PATCH", body: { areaId: "jakarta-selatan" } });
    assert(back.status === 200 && back.json.rider.homeCity === "Jakarta Selatan", "gagal mengembalikan lokasi Jakarta Selatan");
  });

  await test("GET /api/dealers hanya mengembalikan 6 dealer resmi dengan koordinat & jam", async () => {
    const { status, json } = await api("/api/dealers");
    assert(status === 200, `status ${status}`);
    assert(Array.isArray(json.dealers) && json.dealers.length === 6, `jumlah dealer ${json.dealers?.length}`);
    assert(json.dealers.every((d) => d.isOfficial === true), "ada dealer non-resmi");
    assert(json.dealers.every((d) => typeof d.latitude === "number" && typeof d.longitude === "number"), "koordinat hilang");
    assert(json.dealers.every((d) => d.hoursSummary && typeof d.totalBays === "number"), "jam/bay hilang");
    const filtered = await api("/api/dealers?island=Bali");
    assert(filtered.json.dealers.length === 1 && filtered.json.dealers[0].id === "sarana-bali", "filter pulau gagal");
  });

  await test("GET /api/services mengembalikan 5 paket dengan komposisi part", async () => {
    const { status, json } = await api("/api/services");
    assert(status === 200 && json.services.length === 5, "jumlah layanan tidak 5");
    const general = json.services.find((s) => s.id === "general-service");
    assert(general.parts.length === 4 && general.laborPrice === 850000, "komposisi general-service salah");
  });

  await test("BR-07/08: availability part mentah vs stok bebas (reserved tidak ditawarkan)", async () => {
    const stock = await prisma.partStock.findFirst({
      where: { dealerId: "indomobil-jakarta", part: { partNumber: "63798-99A" } },
    });
    const { status, json } = await api("/api/parts/availability?partNumber=63798-99A&dealerId=indomobil-jakarta&qty=2");
    assert(status === 200, `status ${status}`);
    assert(json.selected_dealer_stock === stock.stockQty - stock.reservedQty, "selected_dealer_stock bukan stok bebas");
    assert(json.status === "available" && json.lead_time_days === 0, "status harus available");
    assert("part_number" in json && "alternative_dealers" in json && "name" in json, "bentuk respons tidak lengkap");
  });

  await test("BR-08: transfer_needed menampilkan dealer alternatif & lead time", async () => {
    const { status, json } = await api("/api/parts/availability?partNumber=29400051&dealerId=indomobil-jakarta");
    assert(status === 200, `status ${status}`);
    assert(json.status === "transfer_needed", `status ${json.status}`);
    assert(json.selected_dealer_stock === 0, `stok terpilih ${json.selected_dealer_stock}`);
    assert(json.alternative_dealers.some((d) => d.dealer_id === "anak-elang-jakarta"), "alternatif Anak Elang tidak muncul");
    assert(json.lead_time_days > 0, "lead time transfer harus > 0");
  });

  await test("BR-08: backorder saat tidak ada cabang dengan stok bebas cukup", async () => {
    // Qty sangat besar tidak mungkin tersedia di cabang mana pun.
    const { status, json } = await api("/api/parts/availability?partNumber=29400051&dealerId=indomobil-jakarta&qty=99");
    assert(status === 200 && json.status === "backorder", `status ${json.status}`);
    assert(json.alternative_dealers.length === 0 && json.lead_time_days === 21, "lead time/alternatif backorder salah");
  });

  await test("Dashboard stok admin: stok bebas per SKU, status, dan scoping dealer", async () => {
    const headers = adminHeaders("indomobil-jakarta");
    const { status, json } = await api("/api/admin/stock?dealerId=indomobil-jakarta", { headers });
    assert(status === 200, `status ${status}`);
    assert(json.parts.length === 7 && json.summary.totalSkus === 7, "jumlah SKU tidak 7");
    assert(json.parts.every((p) => p.freeQty === Math.max(0, p.stockQty - p.reservedQty)), "freeQty bukan stock - reserved");
    const filter = json.parts.find((p) => p.partNumber === "29400051");
    assert(filter.status === "transfer_needed" && filter.others.some((d) => d.dealerId === "anak-elang-jakarta"), "status transfer filter salah");
    assert(json.parts.every((p) => p.others.every((d) => d.dealerId !== "indomobil-jakarta")), "dealer sendiri ikut di daftar cabang lain");
    assert((await api("/api/admin/stock?dealerId=indomobil-jakarta")).status === 401, "tanpa PIN harus 401");
    assert((await api("/api/admin/stock?dealerId=indomobil-jakarta", { headers: adminHeaders("sarana-bali") })).status === 403, "dealer lain harus 403");
  });

  await test("Part tidak dikenal → 404; parameter kosong → 400", async () => {
    assert((await api("/api/parts/availability?partNumber=TIDAK-ADA&dealerId=indomobil-jakarta")).status === 404, "harus 404");
    assert((await api("/api/parts/availability?dealerId=indomobil-jakarta")).status === 400, "harus 400");
  });

  await test("BR-02: lookup database → vin_decoder → not_found", async () => {
    const db = await api("/api/motorcycles/lookup", {
      method: "POST",
      body: { vin: "1hd1kbm13pb612345" },
    });
    assert(db.status === 200 && db.json.source === "database", `source ${db.json.source}`);
    assert(db.json.motorcycle.model === "Street Glide" && db.json.history.length >= 2, "detail/riwayat database salah");

    const decoded = await api("/api/motorcycles/lookup", {
      method: "POST",
      body: { vin: "1hd1kbm1 9nb999999" },
    });
    assert(decoded.json.source === "vin_decoder", `source ${decoded.json.source}`);
    assert(decoded.json.data.model === "Street Glide" && decoded.json.data.year === 2023, "hasil decoder salah");

    const notFound = await api("/api/motorcycles/lookup", {
      method: "POST",
      body: { vin: "1HD1ZZZ19NB000001" },
    });
    assert(notFound.json.source === "not_found", `source ${notFound.json.source}`);
    assert((await api("/api/motorcycles/lookup", { method: "POST", body: { vin: "PENDEK" } })).status === 400, "VIN pendek harus 400");
  });

  await test("BR-01: normalisasi VIN/plat, VIN 17 karakter, VIN & plat unik", async () => {
    const invalid = await api("/api/motorcycles", {
      method: "POST",
      body: { riderName: "Test", vin: "1HD1KBM1", model: "X", year: 2023, mileage: 0, sourceType: "ATP" },
    });
    assert(invalid.status === 422 && invalid.json.errors.vin, "VIN pendek harus 422");

    const dupVin = await api("/api/motorcycles", {
      method: "POST",
      body: {
        riderName: "Test",
        vin: riders[0].vin.toLowerCase(),
        plateNumber: "Z 9999 DUP",
        model: "Test",
        year: 2023,
        mileage: 0,
        sourceType: "ATP",
      },
    });
    assert(dupVin.status === 409 && dupVin.json.errors.vin, "VIN duplikat harus 409");

    const dupPlate = await api("/api/motorcycles", {
      method: "POST",
      body: {
        riderName: "Test",
        vin: `1HD1ZZZ19NB${stamp}`.slice(0, 17),
        plateNumber: riders[0].plate.toLowerCase(),
        model: "Test",
        year: 2023,
        mileage: 0,
        sourceType: "ATP",
      },
    });
    assert(dupPlate.status === 409 && dupPlate.json.errors.plateNumber, "plat duplikat harus 409");

    const badSource = await api("/api/motorcycles", {
      method: "POST",
      body: { riderName: "Test", vin: "1HD1ZZZ19NB111111", model: "Test", year: 2023, mileage: 0, sourceType: "LAIN" },
    });
    assert(badSource.status === 422 && badSource.json.errors.sourceType, "sourceType tidak valid harus 422");
  });

  await test("Login admin: PIN salah ditolak, PIN demo diterima", async () => {
    const wrong = await api("/api/admin/verify", { method: "POST", body: { pin: "0000", dealerId: "indomobil-jakarta" } });
    assert(wrong.status === 401, `status ${wrong.status}`);
    const ok = await api("/api/admin/verify", { method: "POST", body: { pin: PIN, dealerId: "indomobil-jakarta" } });
    assert(ok.status === 200 && ok.json.dealer.id === "indomobil-jakarta", "verify gagal");
  });

  await test("KPI dashboard admin memuat 4 metrik utama", async () => {
    const { status, json } = await api("/api/admin/dashboard?dealerId=indomobil-jakarta", {
      headers: adminHeaders("indomobil-jakarta"),
    });
    assert(status === 200, `status ${status}`);
    for (const key of ["totalBookings", "usedBaysToday", "totalBays", "waitingParts", "maxAgingDays", "pendingApproval", "pendingApprovalValue"]) {
      assert(typeof json.kpis[key] === "number", `KPI ${key} hilang`);
    }
    assert(json.kpis.usedBaysToday <= json.kpis.totalBays, "bay terpakai melebihi total");
    assert((await api("/api/admin/dashboard?dealerId=indomobil-jakarta")).status === 401, "tanpa PIN harus 401");
    assert(
      (await api("/api/admin/dashboard?dealerId=indomobil-jakarta", { headers: adminHeaders("sarana-bali") })).status === 403,
      "dealer lain harus 403",
    );
  });

  // ---------------- Kapasitas & double-booking (Plaza Surabaya) ----------------
  const capacityBookings = [];
  await test("BR-05/06: booking mengisi sisa bay; booking berikutnya ditolak saat bay tanggal penuh", async () => {
    const before = await api(`/api/dealers/plaza-surabaya/availability?date=${today}`);
    const remaining = before.json.remainingBays;
    assert(remaining > 0, "butuh sisa bay > 0 untuk tes");

    for (let i = 0; i < remaining; i++) {
      const res = await api("/api/bookings", {
        method: "POST",
        body: {
          motorcycleId: riders[i].motorcycleId,
          dealerId: "plaza-surabaya",
          serviceId: "diagnostic",
          date: today,
          timeSlot: "09:00",
          notes: "smoke test kapasitas",
        },
      });
      assert(res.status === 201, `booking ke-${i + 1} gagal: ${res.status} ${res.json?.error}`);
      assert(res.json.status === "CONFIRMED", `service tanpa part harus langsung CONFIRMED, dapat ${res.json.status}`);
      capacityBookings.push(res.json.booking.id);
    }

    const after = await api(`/api/dealers/plaza-surabaya/availability?date=${today}`);
    assert(after.json.remainingBays === 0, `sisa bay harus 0, dapat ${after.json.remainingBays}`);
    assert(after.json.usedBays === after.json.totalBays, "usedBays harus sama dengan totalBays");

    const extra = await api("/api/bookings", {
      method: "POST",
      body: {
        motorcycleId: riders[3].motorcycleId,
        dealerId: "plaza-surabaya",
        serviceId: "diagnostic",
        date: today,
        timeSlot: "10:00",
      },
    });
    assert(extra.status === 409, `booking saat bay penuh harus 409, dapat ${extra.status}`);
    assert(/bay/i.test(extra.json.error), "pesan error harus menyebut bay");
  });

  await test("Booking ditolak untuk dealer tidak resmi / di masa lalu / slot tidak valid", async () => {
    await prisma.dealer.update({ where: { id: "sarana-bali" }, data: { isOfficial: false } });
    const nonOfficial = await api("/api/bookings", {
      method: "POST",
      body: {
        motorcycleId: riders[3].motorcycleId,
        dealerId: "sarana-bali",
        serviceId: "diagnostic",
        date: addDays(today, 3),
        timeSlot: "10:00",
      },
    });
    await prisma.dealer.update({ where: { id: "sarana-bali" }, data: { isOfficial: true } });
    assert(nonOfficial.status === 422, `dealer non-resmi harus 422, dapat ${nonOfficial.status}`);

    const past = await api("/api/bookings", {
      method: "POST",
      body: {
        motorcycleId: riders[3].motorcycleId,
        dealerId: "siliwangi-bandung",
        serviceId: "diagnostic",
        date: addDays(today, -1),
        timeSlot: "10:00",
      },
    });
    assert(past.status === 422, `tanggal lampau harus 422, dapat ${past.status}`);

    const badSlot = await api("/api/bookings", {
      method: "POST",
      body: {
        motorcycleId: riders[3].motorcycleId,
        dealerId: "siliwangi-bandung",
        serviceId: "diagnostic",
        date: addDays(today, 3),
        timeSlot: "20:00",
      },
    });
    assert(badSlot.status === 422, `slot di luar jam buka harus 422, dapat ${badSlot.status}`);
  });

  // ---------------- Stok, reservasi, PENDING → CONFIRMED ----------------
  const futureDate = addDays(today, 6);
  let confirmedStage1;
  let pendingStage1;
  await test("BR-08: available → CONFIRMED + reservedQty bertambah; stok habis → PENDING backorder", async () => {
    const before = await prisma.partStock.findFirst({
      where: { dealerId: "anak-elang-jakarta", part: { partNumber: "29400051" } },
    });
    const first = await api("/api/bookings", {
      method: "POST",
      body: {
        motorcycleId: riders[0].motorcycleId,
        dealerId: "anak-elang-jakarta",
        serviceId: "stage1",
        date: futureDate,
        timeSlot: "10:00",
      },
    });
    assert(first.status === 201, `status ${first.status} ${JSON.stringify(first.json)}`);
    assert(first.json.status === "CONFIRMED" && first.json.booking.partsStatus === "available", "harus CONFIRMED");
    assert(first.json.booking.reservedPartsJson?.includes("29400051"), "snapshot reservasi tidak tersimpan");
    confirmedStage1 = first.json.booking;

    const after = await prisma.partStock.findFirst({
      where: { dealerId: "anak-elang-jakarta", part: { partNumber: "29400051" } },
    });
    assert(after.reservedQty === before.reservedQty + 1, "reservedQty tidak bertambah 1");

    const second = await api("/api/bookings", {
      method: "POST",
      body: {
        motorcycleId: riders[1].motorcycleId,
        dealerId: "anak-elang-jakarta",
        serviceId: "stage1",
        date: futureDate,
        timeSlot: "11:00",
      },
    });
    assert(second.status === 201, `booking kedua status ${second.status}`);
    assert(second.json.status === "PENDING_STOCK_CHECK", `harus PENDING, dapat ${second.json.status}`);
    assert(second.json.booking.partsStatus === "backorder" && second.json.booking.leadTimeDays === 21, "info backorder salah");
    pendingStage1 = second.json.booking;
  });

  await test("BR-08: konfirmasi PENDING gagal selama stok belum cukup, lalu berhasil setelah stok tersedia", async () => {
    const headers = adminHeaders("anak-elang-jakarta");
    const stillPending = await api(`/api/bookings/${pendingStage1.id}`, {
      method: "PATCH",
      headers,
      body: { status: "CONFIRMED" },
    });
    assert(stillPending.status === 409, `harus 409 saat stok kurang, dapat ${stillPending.status}`);
    assert(stillPending.json.conflict === true && stillPending.json.availability.status === "backorder", "detail konflik stok tidak lengkap");
    const notChanged = await prisma.booking.findUnique({ where: { id: pendingStage1.id } });
    assert(notChanged.status === "PENDING_STOCK_CHECK", "status tidak boleh berubah saat stok kurang");
    assert(
      (await api(`/api/bookings/${pendingStage1.id}`, { method: "PATCH", headers: adminHeaders("siliwangi-bandung"), body: { status: "CONFIRMED" } })).status === 403,
      "admin dealer lain harus 403",
    );

    await prisma.partStock.updateMany({
      where: { dealerId: "anak-elang-jakarta", part: { partNumber: "29400051" } },
      data: { stockQty: { increment: 1 } },
    });
    const ok = await api(`/api/bookings/${pendingStage1.id}`, {
      method: "PATCH",
      headers,
      body: { status: "CONFIRMED", eventNote: "Stok transfer sudah tiba." },
    });
    assert(ok.status === 200, `harus 200, dapat ${ok.status} ${JSON.stringify(ok.json)}`);
    assert(ok.json.booking.status === "CONFIRMED" && ok.json.booking.partsStatus === "available", "status tidak terkonfirmasi");
    assert(ok.json.booking.transferFromDealerId === null, "transferFromDealerId harus dibersihkan");
  });

  // ---------------- Alur work order & approval ----------------
  await test("BR-09: transisi status melompat ditolak; alur CHECKED_IN → … → IN_PROGRESS berjalan", async () => {
    const headers = adminHeaders("anak-elang-jakarta");
    const id = confirmedStage1.id;

    const skip = await api(`/api/bookings/${id}`, { method: "PATCH", headers, body: { status: "COMPLETED" } });
    assert(skip.status === 409, `lompat status harus 409, dapat ${skip.status}`);

    const checkedIn = await api(`/api/bookings/${id}`, { method: "PATCH", headers, body: { status: "CHECKED_IN" } });
    assert(checkedIn.status === 200 && checkedIn.json.booking.workOrder?.status === "CHECKED_IN", "check-in gagal");
    assert(checkedIn.json.booking.workOrder.events.length === 1, "event check-in tidak tercatat");

    const diagnosing = await api(`/api/bookings/${id}`, { method: "PATCH", headers, body: { status: "DIAGNOSING" } });
    assert(diagnosing.status === 200 && diagnosing.json.booking.workOrder.status === "DIAGNOSING", "diagnosa gagal");

    const woId = diagnosing.json.booking.workOrder.id;
    const noItems = await api(`/api/bookings/${id}`, { method: "PATCH", headers, body: { status: "WAITING_APPROVAL" } });
    assert(noItems.status === 409, "kirim approval tanpa item harus 409");

    const addItem = await api(`/api/work-orders/${woId}/estimate-items`, {
      method: "POST",
      headers,
      body: { kind: "JASA", description: "Setel ulang karburator", qty: 1, unitPrice: 300000 },
    });
    assert(addItem.status === 201, `tambah item gagal: ${addItem.status} ${JSON.stringify(addItem.json)}`);
    assert(addItem.json.booking.status === "WAITING_APPROVAL", "status harus otomatis WAITING_APPROVAL");
    assert(addItem.json.booking.workOrder.additionalEstimateStatus === "PENDING", "estimateStatus harus PENDING");

    const itemId = addItem.json.booking.workOrder.estimateItems[0].id;
    const addPart = await api(`/api/work-orders/${woId}/estimate-items`, {
      method: "POST",
      headers,
      body: { kind: "PART", description: "Kampas rem belakang", partNumber: "41806-06", qty: 1, unitPrice: 685000 },
    });
    assert(addPart.status === 201 && addPart.json.booking.workOrder.estimateItems.length === 2, "tambah part gagal");

    const del = await api(`/api/work-orders/${woId}/estimate-items/${itemId}`, { method: "DELETE", headers });
    assert(del.status === 200 && del.json.booking.workOrder.estimateItems.length === 1, "hapus item gagal");

    const approveAsAdmin = await api(`/api/bookings/${id}/approval`, { method: "POST", body: { decision: "APPROVE" } });
    assert(approveAsAdmin.status === 200 && approveAsAdmin.json.booking.status === "IN_PROGRESS", "approval harus lanjut IN_PROGRESS");
    assert(approveAsAdmin.json.booking.workOrder.additionalEstimateStatus === "APPROVED", "estimateStatus harus APPROVED");

    const again = await api(`/api/bookings/${id}/approval`, { method: "POST", body: { decision: "REJECT" } });
    assert(again.status === 409, "approval kedua harus 409");

    const backward = await api(`/api/bookings/${id}`, { method: "PATCH", headers, body: { status: "DIAGNOSING" } });
    assert(backward.status === 409, "mundur ke diagnosa harus 409");
  });

  await test("BR-09/BR-08: QC → READY_FOR_PICKUP → COMPLETED; stok terpakai & bay dilepas", async () => {
    const headers = adminHeaders("anak-elang-jakarta");
    const id = confirmedStage1.id;
    await api(`/api/bookings/${id}`, { method: "PATCH", headers, body: { technicianNote: "Pengerjaan selesai, siap QC." } });

    assert((await api(`/api/bookings/${id}`, { method: "PATCH", headers, body: { status: "WAITING_PARTS" } })).status === 409, "WAITING_PARTS dari IN_PROGRESS harus 409");
    assert((await api(`/api/bookings/${id}`, { method: "PATCH", headers, body: { status: "QC" } })).status === 200, "QC gagal");

    const readinessBefore = await api(`/api/bookings/${id}`);
    assert(readinessBefore.json.booking.workOrder.technicianNote === "Pengerjaan selesai, siap QC.", "catatan teknisi tidak tersimpan");

    const stockBefore = await prisma.partStock.findFirst({
      where: { dealerId: "anak-elang-jakarta", part: { partNumber: "29400051" } },
    });
    const stockGeneralBefore = await prisma.partStock.findFirst({
      where: { dealerId: "anak-elang-jakarta", part: { partNumber: "63798-99A" } },
    });

    assert((await api(`/api/bookings/${id}`, { method: "PATCH", headers, body: { status: "READY_FOR_PICKUP" } })).status === 200, "READY_FOR_PICKUP gagal");
    const stillActive = await prisma.booking.findUnique({ where: { id } });
    assert(stillActive.status === "READY_FOR_PICKUP", "status harus READY_FOR_PICKUP");

    const completed = await api(`/api/bookings/${id}`, { method: "PATCH", headers, body: { status: "COMPLETED" } });
    assert(completed.status === 200 && completed.json.booking.status === "COMPLETED", "COMPLETED gagal");
    assert(completed.json.booking.workOrder.completedAt, "completedAt tidak diisi");
    assert(completed.json.booking.workOrder.events.length >= 6, "linimasa tidak lengkap");

    const stockAfter = await prisma.partStock.findFirst({
      where: { dealerId: "anak-elang-jakarta", part: { partNumber: "29400051" } },
    });
    assert(stockAfter.stockQty === stockBefore.stockQty - 1, "stockQty part tidak berkurang 1");
    assert(stockAfter.reservedQty === stockBefore.reservedQty - 1, "reservedQty part tidak berkurang 1");
    const stockGeneralAfter = await prisma.partStock.findFirst({
      where: { dealerId: "anak-elang-jakarta", part: { partNumber: "63798-99A" } },
    });
    assert(stockGeneralAfter.reservedQty === stockGeneralBefore.reservedQty, "part layanan lain tidak boleh ikut terpakai");

    const afterDone = await api(`/api/bookings/${id}`, { method: "PATCH", headers, body: { status: "QC" } });
    assert(afterDone.status === 409, "status COMPLETED bersifat final");
  });

  await test("Rider menolak estimasi → work order tetap lanjut IN_PROGRESS (BR-09)", async () => {
    const headers = adminHeaders("anak-elang-jakarta");
    const id = pendingStage1.id;
    assert((await api(`/api/bookings/${id}`, { method: "PATCH", headers, body: { status: "CHECKED_IN" } })).status === 200, "check-in gagal");
    assert((await api(`/api/bookings/${id}`, { method: "PATCH", headers, body: { status: "DIAGNOSING" } })).status === 200, "diagnosa gagal");
    const current = await api(`/api/bookings/${id}`);
    const woId = current.json.booking.workOrder.id;
    const add = await api(`/api/work-orders/${woId}/estimate-items`, {
      method: "POST",
      headers,
      body: { kind: "PART", description: "Ban belakang", partNumber: "43198-18", qty: 1, unitPrice: 2850000 },
    });
    assert(add.status === 201 && add.json.booking.status === "WAITING_APPROVAL", "estimasi tidak terkirim");
    const reject = await api(`/api/bookings/${id}/approval`, { method: "POST", body: { decision: "REJECT" } });
    assert(reject.status === 200, `reject status ${reject.status}`);
    assert(reject.json.booking.status === "IN_PROGRESS", "harus lanjut IN_PROGRESS");
    assert(reject.json.booking.workOrder.additionalEstimateStatus === "REJECTED", "estimateStatus harus REJECTED");
    assert(/ditolak/i.test(reject.json.booking.workOrder.events[0].note), "event penolakan tidak tercatat");
  });

  await test("BR-04: dealer non-resmi tidak tampil di /api/dealers", async () => {
    await prisma.dealer.update({ where: { id: "sarana-bali" }, data: { isOfficial: false } });
    const { json } = await api("/api/dealers");
    await prisma.dealer.update({ where: { id: "sarana-bali" }, data: { isOfficial: true } });
    assert(json.dealers.length === 5 && !json.dealers.some((d) => d.id === "sarana-bali"), "dealer non-resmi masih tampil");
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
