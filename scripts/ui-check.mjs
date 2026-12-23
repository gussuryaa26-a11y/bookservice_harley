/**
 * Pemeriksaan visual & alur utama dengan Playwright Core (Chrome lokal).
 * Jalankan saat server aktif:  node scripts/ui-check.mjs
 * Screenshot disimpan ke folder yang ditentukan env SHOT_DIR.
 */
import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";

const BASE = process.env.BASE_URL || "http://localhost:3001";
const SHOT_DIR = process.env.SHOT_DIR || path.join(process.env.TEMP || ".", "opencode", "shots");
fs.mkdirSync(SHOT_DIR, { recursive: true });

const executablePath =
  process.env.CHROME_PATH || "C:\\Users\\LENOVO\\.agent-browser\\browsers\\chrome-154.0.8037.57\\chrome.exe";

const browser = await chromium.launch({ executablePath, headless: true });
const issues = [];
const results = [];

async function run(name, fn) {
  try {
    await fn();
    results.push(`PASS  ${name}`);
  } catch (error) {
    results.push(`FAIL  ${name}: ${error.message.split("\n")[0]}`);
    issues.push(error.message.split("\n")[0]);
  }
}

async function newPage(viewport, colorScheme = "dark") {
  const context = await browser.newContext({ viewport, colorScheme, locale: "id-ID" });
  const page = await context.newPage();
  page.on("pageerror", (error) => issues.push(`pageerror: ${error.message}`));
  page.on("console", (msg) => {
    if (msg.type() === "error" && !msg.text().includes("favicon")) issues.push(`console: ${msg.text().slice(0, 200)}`);
  });
  return { context, page };
}

const shot = async (page, name, fullPage = false) => {
  await page.screenshot({ path: path.join(SHOT_DIR, name), fullPage });
};

// ---------- Desktop: login → rider → admin ----------
const { context, page } = await newPage({ width: 1440, height: 900 }, "dark");

await run("Root / mengarah ke /masuk", async () => {
  await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
  await page.waitForURL("**/masuk", { timeout: 15000 });
  await page.getByRole("group", { name: "Pilih peran akses" }).waitFor({ timeout: 15000 });
  await shot(page, "sys-login-dark.png");
});

await run("Login rider demo Raka (email + password) → /rider dengan sidebar", async () => {
  const emailValue = await page.locator("#rider-email").inputValue();
  if (emailValue) throw new Error("Form email harus kosong sebelum akun demo dipilih");
  await page.getByRole("button", { name: /raka@hdservice\.id/i }).click();
  await page.getByRole("button", { name: /masuk ke workspace rider/i }).click();
  await page.waitForURL("**/rider");
  await page.getByRole("heading", { name: /selamat datang, raka/i }).waitFor();
  await page.getByRole("navigation", { name: "Navigasi workspace" }).waitFor();
  await page.waitForTimeout(900);
  await shot(page, "sys-rider-dashboard.png");
});

await run("Sidebar rider → Work Order & Riwayat", async () => {
  await page.locator("#app-sidebar").getByRole("link", { name: "Work Order & Riwayat", exact: true }).click();
  await page.waitForURL("**/rider/booking");
  await page.getByRole("tab", { name: /sedang berjalan/i }).waitFor();
  await page.waitForTimeout(700);
  await shot(page, "sys-rider-bookings.png");
});

await run("Booking Servis: peta dealer + rekomendasi dari kota tempat tinggal + pilih dealer", async () => {
  await page.locator("#app-sidebar").getByRole("link", { name: "Booking Servis", exact: true }).click();
  await page.waitForURL("**/booking");
  await page.getByRole("heading", { name: /pilih motor & dealer/i }).waitFor();
  const dealerList = page.getByRole("list", { name: "Daftar dealer resmi tujuan servis" });
  await dealerList.getByRole("button").first().waitFor();
  await page.waitForTimeout(1500);
  const readMap = () =>
    page.locator(".leaflet-container").first().evaluate((el) => ({
      zoom: Number((el).dataset.mapZoom || 0),
      lat: Number((el).dataset.mapLat || 0),
      lng: Number((el).dataset.mapLng || 0),
    }));

  // Peta otomatis zoom ke area tempat tinggal (Raka: Jakarta Selatan).
  const initialMap = await readMap();
  if (!(initialMap.zoom >= 10.5 && Math.abs(initialMap.lat - -6.2615) < 0.25 && Math.abs(initialMap.lng - 106.8106) < 0.25)) {
    throw new Error(`Peta tidak otomatis zoom ke Jakarta Selatan: ${JSON.stringify(initialMap)}`);
  }
  const firstDefault = (await dealerList.getByRole("button").first().innerText()).replace(/\s+/g, " ");
  if (!/Rekomendasi #1/i.test(firstDefault)) throw new Error(`Item pertama tidak bertanda rekomendasi: ${firstDefault}`);
  if (!/dari rumah/i.test(firstDefault)) throw new Error("Jarak dari rumah tidak tampil");

  // Ganti tempat tinggal ke Bandung → rekomendasi #1 Siliwangi & peta otomatis zoom ke Bandung.
  await page.locator("#rider-home-area").selectOption("bandung");
  await page.waitForFunction(() => {
    const list = document.querySelector('ul[aria-label="Daftar dealer resmi tujuan servis"]');
    const first = list?.querySelector("button");
    const map = document.querySelector(".leaflet-container");
    const zoom = Number(map?.getAttribute("data-map-zoom") || 0);
    const lat = Number(map?.getAttribute("data-map-lat") || 0);
    const lng = Number(map?.getAttribute("data-map-lng") || 0);
    return Boolean(
      first && /Siliwangi/i.test(first.textContent || "") && /Rekomendasi #1/i.test(first.textContent || "") &&
      zoom >= 10.5 && Math.abs(lat - -6.9175) < 0.25 && Math.abs(lng - 107.6191) < 0.25,
    );
  }, { timeout: 12000 });
  await page.waitForTimeout(700);
  await shot(page, "sys-booking-map-bandung.png");

  // Pulau Bali: hanya Sarana Bali (dealer satu pulau) yang boleh menjadi rekomendasi.
  await page.locator("#rider-home-area").selectOption("denpasar");
  await page.waitForFunction(() => {
    const list = document.querySelector('ul[aria-label="Daftar dealer resmi tujuan servis"]');
    const first = list?.querySelector("button");
    const map = document.querySelector(".leaflet-container");
    const zoom = Number(map?.getAttribute("data-map-zoom") || 0);
    const lat = Number(map?.getAttribute("data-map-lat") || 0);
    return Boolean(
      first && /Sarana Bali/i.test(first.textContent || "") && /Rekomendasi #1/i.test(first.textContent || "") &&
      zoom >= 10.5 && Math.abs(lat - -8.6705) < 0.25,
    );
  }, { timeout: 12000 });
  await page.waitForTimeout(500);
  const baliRecommended = await dealerList.locator("button", { hasText: /Rekomendasi #/ }).count();
  if (baliRecommended !== 1) throw new Error(`Pulau Bali harus punya tepat 1 dealer rekomendasi, dapat ${baliRecommended}`);
  await dealerList.getByText(/Di luar Pulau Bali · bukan rekomendasi/i).waitFor();
  await shot(page, "sys-booking-map-bali.png");

  // Pulau Sumatera (tidak ada dealer): tidak boleh ada rekomendasi dari pulau lain.
  await page.locator("#rider-home-area").selectOption("medan");
  await page.waitForFunction(() => {
    const list = document.querySelector('ul[aria-label="Daftar dealer resmi tujuan servis"]');
    const map = document.querySelector(".leaflet-container");
    const zoom = Number(map?.getAttribute("data-map-zoom") || 0);
    const lat = Number(map?.getAttribute("data-map-lat") || 0);
    return Boolean(
      list && document.body.textContent?.includes("Belum ada dealer resmi di Pulau Sumatera") &&
      !list.textContent?.includes("Rekomendasi #") &&
      zoom >= 8.5 && Math.abs(lat - 3.5952) < 0.3,
    );
  }, { timeout: 12000 });
  await page.waitForTimeout(400);

  // Kembalikan ke Jakarta Selatan → peta zoom lagi ke Jakarta Selatan, lalu pilih Indomobil dari daftar.
  await page.locator("#rider-home-area").selectOption("jakarta-selatan");
  await page.waitForFunction(() => {
    const list = document.querySelector('ul[aria-label="Daftar dealer resmi tujuan servis"]');
    const first = list?.querySelector("button");
    const map = document.querySelector(".leaflet-container");
    const zoom = Number(map?.getAttribute("data-map-zoom") || 0);
    const lat = Number(map?.getAttribute("data-map-lat") || 0);
    const lng = Number(map?.getAttribute("data-map-lng") || 0);
    return Boolean(first && !/Siliwangi/i.test(first.textContent || "") && zoom >= 10.5 && Math.abs(lat - -6.2615) < 0.25 && Math.abs(lng - 106.8106) < 0.25);
  }, { timeout: 12000 });
  await dealerList.getByRole("button", { name: /Indomobil Jakarta/i }).click();
  await page.getByText(/Sisa bay untuk/i).waitFor();
  const selected = await dealerList.getByRole("button", { name: /Indomobil Jakarta/i }).getAttribute("aria-pressed");
  if (selected !== "true") throw new Error("Dealer dari daftar peta tidak terpilih");
  await page.waitForTimeout(1000);
  const selectedMap = await readMap();
  if (!(selectedMap.zoom >= 11.5 && Math.abs(selectedMap.lat - -6.2425) < 0.2)) {
    throw new Error(`Peta tidak fokus ke dealer terpilih: ${JSON.stringify(selectedMap)}`);
  }
  await shot(page, "sys-booking.png");

  // Tombol "Kembali ke area saya" mengembalikan peta ke area tempat tinggal.
  await page.getByRole("button", { name: /kembali ke area saya/i }).click();
  await page.waitForFunction(() => {
    const map = document.querySelector(".leaflet-container");
    const lat = Number(map?.getAttribute("data-map-lat") || 0);
    const zoom = Number(map?.getAttribute("data-map-zoom") || 0);
    return zoom >= 10.5 && Math.abs(lat - -6.2615) < 0.25;
  }, { timeout: 10000 });
});

await run("Logout Raka → login akun demo kedua (Dimas) → /rider", async () => {
  await page.getByRole("button", { name: /keluar dari sistem/i }).click();
  await page.waitForURL("**/masuk");
  await page.getByRole("button", { name: /dimas@hdservice\.id/i }).click();
  await page.getByRole("button", { name: /masuk ke workspace rider/i }).click();
  await page.waitForURL("**/rider");
  await page.getByRole("heading", { name: /selamat datang, dimas/i }).waitFor();
  await page.waitForTimeout(800);
  await shot(page, "sys-rider-dimas.png");
});

await run("Logout Dimas → login admin (Indomobil, PIN 1234) → /admin", async () => {
  await page.getByRole("button", { name: /keluar dari sistem/i }).click();
  await page.waitForURL("**/masuk");
  await page.getByRole("button", { name: /admin dealer/i }).click();
  await page.locator("#admin-dealer").selectOption("indomobil-jakarta");
  await page.fill("#admin-pin", "1234");
  await page.getByRole("button", { name: /masuk ke dashboard dealer/i }).click();
  await page.waitForURL("**/admin");
  await page.getByRole("heading", { name: /indomobil harley-davidson/i }).waitFor();
  await page.waitForTimeout(900);
  await shot(page, "sys-admin-overview.png", true);
});

await run("Sidebar admin → Antrean Work Order + filter status", async () => {
  await page.locator("#app-sidebar").getByRole("link", { name: "Antrean Work Order", exact: true }).click();
  await page.waitForURL("**/admin/antrean");
  await page.getByRole("heading", { name: /antrean work order/i }).waitFor();
  await page.getByRole("button", { name: /menunggu stok/i }).click();
  await page.waitForURL(/status=PENDING_STOCK_CHECK/);
  await page.waitForTimeout(500);
  await shot(page, "sys-admin-queue.png");
});

await run("Sidebar admin → Stok Suku Cadang + filter", async () => {
  await page.locator("#app-sidebar").getByRole("link", { name: "Stok Suku Cadang", exact: true }).click();
  await page.waitForURL("**/admin/stok");
  await page.getByRole("heading", { name: /stok suku cadang/i }).waitFor();
  await page.waitForTimeout(600);
  await shot(page, "sys-admin-stock.png", true);
});

await run("Admin buka detail work order dari antrean", async () => {
  await page.locator("#app-sidebar").getByRole("link", { name: "Antrean Work Order", exact: true }).click();
  await page.waitForURL("**/admin/antrean");
  await page.waitForTimeout(500);
  await page.getByRole("link", { name: "KELOLA" }).first().click();
  await page.waitForURL(/\/admin\/order\//);
  await page.getByText(/kontrol work order/i).waitFor();
  await page.waitForTimeout(500);
  await shot(page, "sys-admin-order.png", true);
});

await context.close();

// ---------- Mobile ----------
const mobile = await newPage({ width: 390, height: 844 }, "light");
await run("Login admin mobile (terang) + buka drawer navigasi", async () => {
  await mobile.page.goto(`${BASE}/masuk?peran=admin`, { waitUntil: "networkidle" });
  await shot(mobile.page, "sys-login-mobile.png");
  await mobile.page.locator("#admin-dealer").selectOption("indomobil-jakarta");
  await mobile.page.fill("#admin-pin", "1234");
  await mobile.page.getByRole("button", { name: /masuk ke dashboard dealer/i }).click();
  await mobile.page.waitForURL("**/admin");
  await mobile.page.waitForTimeout(800);
  await shot(mobile.page, "sys-admin-mobile.png");
  await mobile.page.getByRole("button", { name: /buka menu navigasi/i }).click();
  await mobile.page.waitForTimeout(400);
  await shot(mobile.page, "sys-admin-mobile-nav.png");
  const sidebarVisible = await mobile.page.locator("#app-sidebar").evaluate((el) => el.getBoundingClientRect().x >= 0);
  if (!sidebarVisible) throw new Error("Drawer sidebar tidak terbuka");
  await mobile.page.locator("#app-sidebar").getByRole("link", { name: "Stok Suku Cadang", exact: true }).click();
  await mobile.page.waitForURL("**/admin/stok");
  await mobile.page.getByRole("heading", { name: /stok suku cadang/i }).waitFor();
  await mobile.page.waitForTimeout(600);
  await shot(mobile.page, "sys-admin-stock-mobile.png");
});
await mobile.context.close();

await browser.close();

console.log(results.join("\n"));
if (issues.length > 0) {
  console.log("\nCatatan console/error:");
  for (const issue of [...new Set(issues)]) console.log(`- ${issue}`);
}
console.log(`\nScreenshot disimpan di ${SHOT_DIR}`);
if (results.some((r) => r.startsWith("FAIL"))) process.exitCode = 1;
