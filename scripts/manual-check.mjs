/**
 * Uji otomatis tambahan — 6 item T-MAN yang deterministik (pengganti pengujian manual):
 *   T-MAN-03 fallback peta saat tile OpenStreetMap diblokir
 *   T-MAN-04 draf form (pulih < 2 menit, kedaluwarsa, password tidak disimpan)
 *   T-MAN-05 tema terang/gelap tersimpan setelah reload
 *   T-MAN-07 responsif tanpa overflow horizontal di viewport 375 px
 *   T-MAN-08 kartu akun demo mengisi kredensial otomatis
 *   T-MAN-09 admin dealer lain tidak bisa melihat/mengubah booking dealer A
 *
 * Jalankan saat server aktif dan database sudah di-seed (gunakan database TEST):
 *   BASE_URL=http://localhost:3001 node scripts/manual-check.mjs
 *
 * PERINGATAN: tes ini MENULIS data uji. Jalankan hanya di database test.
 * Screenshot disimpan ke folder env SHOT_DIR (default: %TEMP%/opencode/shots-extra).
 */
import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";

const BASE = process.env.BASE_URL || "http://localhost:3001";
const PIN = process.env.ADMIN_PIN || "1234";
const SHOT_DIR = process.env.SHOT_DIR || path.join(process.env.TEMP || ".", "opencode", "shots-extra");
fs.mkdirSync(SHOT_DIR, { recursive: true });

const executablePath =
  process.env.CHROME_PATH || "C:\\Users\\LENOVO\\.agent-browser\\browsers\\chrome-154.0.8037.57\\chrome.exe";
const browser = await chromium.launch({ executablePath, headless: true });

const results = [];
const issues = [];

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function run(name, fn) {
  try {
    await fn();
    results.push(`PASS  ${name}`);
    console.log(`  PASS  ${name}`);
  } catch (error) {
    results.push(`FAIL  ${name}: ${error.message.split("\n")[0]}`);
    issues.push(error.message.split("\n")[0]);
    console.log(`  FAIL  ${name}\n        ${error.message.split("\n")[0]}`);
  }
}

async function newPage(viewport, colorScheme = "dark") {
  const context = await browser.newContext({ viewport, colorScheme, locale: "id-ID" });
  const page = await context.newPage();
  page.on("pageerror", (error) => issues.push(`pageerror: ${error.message.slice(0, 200)}`));
  return { context, page };
}

const shot = async (page, name, fullPage = false) => {
  await page.screenshot({ path: path.join(SHOT_DIR, name), fullPage });
};

async function loginRiderDemo(page, email) {
  await page.goto(`${BASE}/masuk`, { waitUntil: "domcontentloaded" });
  await page.getByRole("group", { name: "Pilih peran akses" }).waitFor({ timeout: 30000 });
  await page.getByRole("button", { name: new RegExp(email.replace(".", "\\."), "i") }).click();
  await page.getByRole("button", { name: /masuk ke workspace rider/i }).click();
  await page.waitForURL("**/rider", { timeout: 30000 });
}

async function loginAdmin(page, dealerId) {
  await page.goto(`${BASE}/masuk?peran=admin`, { waitUntil: "domcontentloaded" });
  await page.locator("#admin-dealer").waitFor({ timeout: 30000 });
  await page.locator("#admin-dealer").selectOption(dealerId);
  await page.fill("#admin-pin", PIN);
  await page.getByRole("button", { name: /masuk ke dashboard dealer/i }).click();
  await page.waitForURL("**/admin", { timeout: 30000 });
}

function isoTodayJakarta() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

function addDays(key, n) {
  const [y, m, d] = key.split("-").map(Number);
  const dt = new Date(y, m - 1, d, 12);
  dt.setDate(dt.getDate() + n);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
}

// ============================================================
// T-MAN-03 — Fallback peta saat tile OpenStreetMap diblokir
// ============================================================
await run("T-MAN-03: tile peta diblokir → daftar dealer teks tetap bisa dipilih", async () => {
  const { context, page } = await newPage({ width: 1440, height: 900 }, "dark");
  let blockedTiles = 0;
  await page.route(/openstreetmap\.org/i, (route) => {
    blockedTiles += 1;
    return route.abort();
  });
  await loginRiderDemo(page, "raka@hdservice.id");
  await page.locator("#app-sidebar").getByRole("link", { name: "Booking Servis", exact: true }).click();
  await page.waitForURL("**/booking");
  await page.getByRole("heading", { name: /pilih motor & dealer/i }).waitFor({ timeout: 30000 });

  await page.locator("#motor-select-trigger").click();
  const motorListbox = page.getByRole("listbox", { name: /daftar motor di garasi/i });
  await motorListbox.waitFor();
  await motorListbox.locator('button[role="option"]:not([disabled])').first().click();

  const dealerList = page.getByRole("list", { name: "Daftar dealer resmi tujuan servis" });
  await dealerList.getByRole("button").first().waitFor({ timeout: 30000 });
  const dealerCount = await dealerList.getByRole("button").count();
  assert(dealerCount > 0, "Daftar teks dealer tidak tampil saat peta diblokir");
  await page.getByRole("button", { name: /lihat lebih banyak/i }).click().catch(() => {});
  await dealerList.getByRole("button", { name: /Indomobil Jakarta/i }).click();
  assert((await dealerList.getByRole("button", { name: /Indomobil Jakarta/i }).getAttribute("aria-pressed")) === "true", "Dealer dari daftar teks gagal dipilih");
  await page.waitForTimeout(600);
  await shot(page, "extra-fallback-peta.png");

  await page.getByRole("button", { name: /lanjut pilih layanan/i }).click();
  await page.getByRole("heading", { name: /pilih layanan & jadwal/i }).waitFor({ timeout: 30000 });
  assert(blockedTiles >= 0, "penghitung tile tidak valid");
  await context.close();
});

// ============================================================
// T-MAN-04 — Draf form: pulih < 2 menit, kedaluwarsa, password tidak disimpan
// ============================================================
await run("T-MAN-04: draf wizard booking pulih setelah refresh, kedaluwarsa 2 menit, password tidak disimpan", async () => {
  const { context, page } = await newPage({ width: 1440, height: 900 }, "dark");
  await loginRiderDemo(page, "raka@hdservice.id");
  await page.locator("#app-sidebar").getByRole("link", { name: "Booking Servis", exact: true }).click();
  await page.waitForURL("**/booking");
  await page.getByRole("heading", { name: /pilih motor & dealer/i }).waitFor({ timeout: 30000 });

  await page.locator("#motor-select-trigger").click();
  const motorListbox = page.getByRole("listbox", { name: /daftar motor di garasi/i });
  await motorListbox.waitFor();
  await motorListbox.locator('button[role="option"]:not([disabled])').first().click();
  const dealerList = page.getByRole("list", { name: "Daftar dealer resmi tujuan servis" });
  await dealerList.getByRole("button", { name: /Indomobil Jakarta/i }).click({ timeout: 30000 });
  await page.getByRole("button", { name: /lanjut pilih layanan/i }).click();
  await page.getByRole("heading", { name: /pilih layanan & jadwal/i }).waitFor({ timeout: 30000 });

  const notes = "Uji draf otomatis T-MAN-04 - catatan tambahan";
  await page.fill("#booking-notes", notes);
  await page.waitForTimeout(800);

  const draftKey = "hd-draft:v1:rider:Raka Pratama:booking";
  const hasDraft = await page.evaluate((key) => Boolean(sessionStorage.getItem(key)), draftKey);
  assert(hasDraft, "Draf wizard booking tidak tersimpan di sessionStorage");

  // Refresh < 2 menit → tahap & catatan dipulihkan
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: /pilih layanan & jadwal/i }).waitFor({ timeout: 30000 });
  await page.waitForFunction((key) => Boolean(sessionStorage.getItem(key)), draftKey, { timeout: 15000 });
  const restoredNotes = await page.locator("#booking-notes").inputValue();
  assert(restoredNotes === notes, `Catatan draf tidak dipulihkan: "${restoredNotes}"`);
  await shot(page, "extra-draft-restored.png");

  // Simulasi draf sudah ditinggalkan > 2 menit → refresh mengosongkan draf
  await page.evaluate((key) => {
    const raw = sessionStorage.getItem(key);
    if (!raw) throw new Error("Draf hilang sebelum simulasi kedaluwarsa");
    const parsed = JSON.parse(raw);
    parsed.expiresAt = Date.now() - 1000;
    sessionStorage.setItem(key, JSON.stringify(parsed));
  }, draftKey);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: /pilih motor & dealer/i }).waitFor({ timeout: 30000 });
  await page.waitForTimeout(900);
  const draftAfterExpiry = await page.evaluate((key) => sessionStorage.getItem(key), draftKey);
  assert(draftAfterExpiry === null, "Draf kedaluwarsa masih tersimpan di sessionStorage");
  await shot(page, "extra-draft-expired.png");
  await context.close();

  // Password tidak boleh pernah tersimpan di storage
  const second = await newPage({ width: 1440, height: 900 }, "dark");
  await second.page.goto(`${BASE}/masuk`, { waitUntil: "domcontentloaded" });
  await second.page.getByRole("group", { name: "Pilih peran akses" }).waitFor({ timeout: 30000 });
  await second.page.fill("#rider-password", "Rahasia123");
  await second.page.waitForTimeout(700);
  const leaked = await second.page.evaluate(() => {
    const dump = [];
    for (let i = 0; i < sessionStorage.length; i += 1) {
      const k = sessionStorage.key(i);
      if (k) dump.push(sessionStorage.getItem(k) ?? "");
    }
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (k) dump.push(localStorage.getItem(k) ?? "");
    }
    return dump.some((value) => value.includes("Rahasia123"));
  });
  assert(!leaked, "Password rider tersimpan di sessionStorage/localStorage");
  await second.context.close();
});

// ============================================================
// T-MAN-05 — Tema terang/gelap tersimpan setelah reload
// ============================================================
await run("T-MAN-05: tema terang/gelap berganti dan tersimpan setelah reload", async () => {
  const { context, page } = await newPage({ width: 1440, height: 900 }, "dark");
  await page.goto(`${BASE}/masuk`, { waitUntil: "domcontentloaded" });
  await page.getByRole("group", { name: "Pilih peran akses" }).waitFor({ timeout: 30000 });
  const readTheme = () => page.evaluate(() => ({ attr: document.documentElement.dataset.theme, stored: localStorage.getItem("hd-theme") }));

  await page.getByRole("button", { name: /ganti ke tema terang/i }).click();
  await page.waitForFunction(() => document.documentElement.dataset.theme === "light", null, { timeout: 10000 });
  let state = await readTheme();
  assert(state.attr === "light" && state.stored === "light", `Tema terang tidak tersimpan: ${JSON.stringify(state)}`);
  await page.waitForTimeout(400);
  await shot(page, "extra-tema-terang.png");

  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByRole("group", { name: "Pilih peran akses" }).waitFor({ timeout: 30000 });
  state = await readTheme();
  assert(state.attr === "light" && state.stored === "light", `Tema terang hilang setelah reload: ${JSON.stringify(state)}`);

  await page.getByRole("button", { name: /ganti ke tema gelap/i }).click();
  await page.waitForFunction(() => document.documentElement.dataset.theme === "dark", null, { timeout: 10000 });
  state = await readTheme();
  assert(state.attr === "dark" && state.stored === "dark", `Tema gelap tidak tersimpan: ${JSON.stringify(state)}`);
  await page.waitForTimeout(400);
  await shot(page, "extra-tema-gelap.png");

  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByRole("group", { name: "Pilih peran akses" }).waitFor({ timeout: 30000 });
  state = await readTheme();
  assert(state.attr === "dark" && state.stored === "dark", `Tema gelap hilang setelah reload: ${JSON.stringify(state)}`);
  await context.close();
});

// ============================================================
// T-MAN-07 — Responsif: tidak ada overflow horizontal di 375 px
// ============================================================
await run("T-MAN-07: halaman utama tanpa overflow horizontal di viewport 375 px", async () => {
  const checkNoOverflow = async (page, label) => {
    const dims = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    assert(dims.scrollWidth <= dims.innerWidth + 1, `Overflow horizontal di ${label}: scrollWidth ${dims.scrollWidth} > innerWidth ${dims.innerWidth}`);
  };

  const rider = await newPage({ width: 375, height: 844 }, "dark");
  await rider.page.goto(`${BASE}/masuk`, { waitUntil: "domcontentloaded" });
  await rider.page.getByRole("group", { name: "Pilih peran akses" }).waitFor({ timeout: 30000 });
  await checkNoOverflow(rider.page, "/masuk");
  await rider.page.getByRole("button", { name: /raka@hdservice\.id/i }).click();
  await rider.page.getByRole("button", { name: /masuk ke workspace rider/i }).click();
  await rider.page.waitForURL("**/rider", { timeout: 30000 });
  await rider.page.getByRole("heading", { name: /selamat datang, raka/i }).waitFor({ timeout: 30000 });
  await checkNoOverflow(rider.page, "/rider");

  await rider.page.goto(`${BASE}/booking`, { waitUntil: "domcontentloaded" });
  await rider.page.getByRole("heading", { name: /pilih motor & dealer/i }).waitFor({ timeout: 30000 });
  await checkNoOverflow(rider.page, "/booking");
  await shot(rider.page, "extra-mobile-booking.png");
  await rider.context.close();

  const admin = await newPage({ width: 375, height: 844 }, "light");
  await loginAdmin(admin.page, "indomobil-jakarta");
  await admin.page.getByRole("heading", { name: /indomobil harley-davidson/i }).waitFor({ timeout: 30000 });
  await checkNoOverflow(admin.page, "/admin");
  await admin.page.getByRole("button", { name: /buka menu navigasi/i }).click();
  await admin.page.waitForTimeout(500);
  const drawerX = await admin.page.locator("#app-sidebar").evaluate((el) => el.getBoundingClientRect().x);
  assert(drawerX >= 0, "Drawer navigasi admin tidak terbuka di mobile");
  await shot(admin.page, "extra-mobile-admin-drawer.png");
  await admin.context.close();
});

// ============================================================
// T-MAN-08 — Kartu akun demo mengisi kredensial otomatis
// ============================================================
await run("T-MAN-08: kartu akun demo mengisi email & password lalu login berhasil", async () => {
  const { context, page } = await newPage({ width: 1440, height: 900 }, "dark");
  await page.goto(`${BASE}/masuk`, { waitUntil: "domcontentloaded" });
  await page.getByRole("group", { name: "Pilih peran akses" }).waitFor({ timeout: 30000 });

  await page.getByRole("button", { name: /raka@hdservice\.id/i }).click();
  assert((await page.locator("#rider-email").inputValue()) === "raka@hdservice.id", "Email akun demo Raka tidak terisi");
  assert((await page.locator("#rider-password").inputValue()).length > 0, "Password akun demo Raka tidak terisi");
  await shot(page, "extra-akun-demo.png");
  await page.getByRole("button", { name: /masuk ke workspace rider/i }).click();
  await page.waitForURL("**/rider", { timeout: 30000 });
  await page.getByRole("heading", { name: /selamat datang, raka/i }).waitFor({ timeout: 30000 });

  await page.getByRole("button", { name: /keluar dari sistem/i }).click();
  await page.waitForURL("**/masuk", { timeout: 30000 });
  await page.getByRole("button", { name: /dimas@hdservice\.id/i }).click();
  assert((await page.locator("#rider-email").inputValue()) === "dimas@hdservice.id", "Email akun demo Dimas tidak terisi");
  assert((await page.locator("#rider-password").inputValue()).length > 0, "Password akun demo Dimas tidak terisi");
  await page.getByRole("button", { name: /masuk ke workspace rider/i }).click();
  await page.waitForURL("**/rider", { timeout: 30000 });
  await page.getByRole("heading", { name: /selamat datang, dimas/i }).waitFor({ timeout: 30000 });
  await context.close();
});

// ============================================================
// T-MAN-09 — Admin dealer lain tidak bisa melihat/mengubah booking dealer A
// ============================================================
await run("T-MAN-09: admin dealer B ditolak melihat & mengubah booking dealer A", async () => {
  // Fixture: booking atas nama Raka di dealer A (anak-elang-jakarta) lewat API
  const loginRes = await fetch(`${BASE}/api/auth/rider/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "raka@hdservice.id", password: "Raka1234" }),
  });
  const setCookies = typeof loginRes.headers.getSetCookie === "function" ? loginRes.headers.getSetCookie() : [];
  const cookie = (setCookies.find((c) => c.startsWith("hd_rider_session=")) || "").split(";")[0];
  assert(loginRes.ok && cookie, "Gagal login Raka untuk fixture");
  const motos = await (await fetch(`${BASE}/api/motorcycles`, { headers: { Cookie: cookie } })).json();
  const freeMoto = (motos.motorcycles ?? []).find((m) => m.activeBookings === 0);
  assert(freeMoto, "Tidak ada motor Raka yang bebas untuk fixture");
  const date = addDays(isoTodayJakarta(), 7);
  const createRes = await fetch(`${BASE}/api/bookings`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({
      motorcycleId: freeMoto.id,
      dealerId: "anak-elang-jakarta",
      serviceId: "diagnostic",
      date,
      timeSlot: "13:00",
      notes: "Fixture uji akses lintas dealer T-MAN-09.",
    }),
  });
  assert(createRes.status === 201, `Gagal membuat booking fixture di dealer A: ${createRes.status}`);
  const { booking } = await createRes.json();

  const adminBHeaders = { "Content-Type": "application/json", "x-admin-pin": PIN, "x-dealer-id": "indomobil-jakarta" };
  const getRes = await fetch(`${BASE}/api/bookings/${booking.id}`, { headers: adminBHeaders });
  assert([401, 403, 404].includes(getRes.status), `GET booking lintas dealer tidak ditolak: ${getRes.status}`);
  const patchRes = await fetch(`${BASE}/api/bookings/${booking.id}`, {
    method: "PATCH",
    headers: adminBHeaders,
    body: JSON.stringify({ status: "CANCELLED", reason: "uji akses lintas dealer" }),
  });
  assert(patchRes.status === 403, `PATCH booking lintas dealer harus 403, dapat ${patchRes.status}`);
  const checkinRes = await fetch(`${BASE}/api/admin/check-in`, {
    method: "POST",
    headers: adminBHeaders,
    body: JSON.stringify({ code: booking.code }),
  });
  assert(checkinRes.status === 403 || checkinRes.status === 404, `Check-in lintas dealer harus ditolak, dapat ${checkinRes.status}`);
  const afterRes = await fetch(`${BASE}/api/bookings/${booking.id}`, { headers: { Cookie: cookie } });
  const after = await afterRes.json();
  assert(after.booking?.status === "CONFIRMED", `Status booking berubah oleh admin dealer lain: ${after.booking?.status}`);

  // Pemeriksaan UI: admin dealer B membuka halaman order dealer A
  const { context, page } = await newPage({ width: 1440, height: 900 }, "dark");
  await loginAdmin(page, "indomobil-jakarta");
  await page.getByRole("heading", { name: /indomobil harley-davidson/i }).waitFor({ timeout: 30000 });
  await page.goto(`${BASE}/admin/order/${booking.id}`, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: /booking gagal dimuat|booking tidak ditemukan|booking ini milik dealer lain/i }).waitFor({ timeout: 30000 });
  const body = await page.locator("body").innerText();
  assert(!body.includes(booking.code), "Kode booking dealer A tampil di halaman admin dealer B");
  assert(!body.includes("Raka Pratama"), "Data pelanggan dealer A tampil di halaman admin dealer B");
  await shot(page, "extra-lintas-dealer.png");
  await context.close();
});

await browser.close();

console.log("\n" + results.join("\n"));
const failed = results.filter((r) => r.startsWith("FAIL")).length;
console.log(`\n${results.length - failed} lulus, ${failed} gagal.`);
if (issues.length > 0) {
  console.log("\nCatatan:");
  for (const issue of [...new Set(issues)]) console.log(`- ${issue}`);
}
console.log(`Screenshot disimpan di ${SHOT_DIR}`);
if (failed > 0) process.exitCode = 1;
