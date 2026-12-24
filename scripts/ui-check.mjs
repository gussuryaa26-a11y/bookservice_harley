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

// Fixture uji UI: seed bersih tidak berisi booking; buat 1 booking (otomatis CONFIRMED) untuk menguji antrean, QR, & detail admin.
let fixtureBookingCode = "";
let fixtureCancelBookingId = "";
async function createConfirmedBookingFixture() {
  try {
    const todayKey = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    const [y, m, d] = todayKey.split("-").map(Number);
    const dt = new Date(y, m - 1, d, 12);
    dt.setDate(dt.getDate() + 7);
    const date = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
    const loginRes = await fetch(`${BASE}/api/auth/rider/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "raka@hdservice.id", password: "Raka1234" }),
    });
    const setCookies = typeof loginRes.headers.getSetCookie === "function" ? loginRes.headers.getSetCookie() : [];
    const cookie = (setCookies.find((c) => c.startsWith("hd_rider_session=")) || "").split(";")[0];
    if (!loginRes.ok || !cookie) return;
    const motosRes = await fetch(`${BASE}/api/motorcycles`, { headers: { Cookie: cookie } });
    if (!motosRes.ok) return;
    const motos = await motosRes.json();
    const freeMotos = (motos.motorcycles ?? []).filter((item) => item.activeBookings === 0);
    const moto = freeMotos[0];
    if (!moto) return;
    const bookingRes = await fetch(`${BASE}/api/bookings`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({
        motorcycleId: moto.id,
        dealerId: "indomobil-jakarta",
        serviceId: "diagnostic",
        date,
        timeSlot: "13:00",
        notes: "Fixture uji UI antrean admin.",
      }),
    });
    if (bookingRes.ok) {
      const data = await bookingRes.json();
      fixtureBookingCode = data?.booking?.code ?? "";
    }
    const dimasLogin = await fetch(`${BASE}/api/auth/rider/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "dimas@hdservice.id", password: "Dimas1234" }),
    });
    const dimasCookie = ((typeof dimasLogin.headers.getSetCookie === "function" ? dimasLogin.headers.getSetCookie() : []).find((c) => c.startsWith("hd_rider_session=")) || "").split(";")[0];
    if (dimasLogin.ok && dimasCookie) {
      const dimasMotos = await (await fetch(`${BASE}/api/motorcycles`, { headers: { Cookie: dimasCookie } })).json();
      const dimasMoto = (dimasMotos.motorcycles ?? []).find((item) => item.activeBookings === 0);
      if (dimasMoto) {
        const secondRes = await fetch(`${BASE}/api/bookings`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Cookie: dimasCookie },
          body: JSON.stringify({
            motorcycleId: dimasMoto.id,
            dealerId: "indomobil-jakarta",
            serviceId: "diagnostic",
            date,
            timeSlot: "15:00",
            notes: "Fixture uji batal booking rider.",
          }),
        });
        if (secondRes.ok) {
          const secondData = await secondRes.json();
          fixtureCancelBookingId = secondData?.booking?.id ?? "";
        }
      }
    }
  } catch {
    // Bila fixture gagal dibuat, UI check tetap berjalan terhadap data yang ada.
  }
}
await createConfirmedBookingFixture();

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

await run("Daftar akun rider baru → langsung masuk /rider (empty state) → keluar", async () => {
  const stamp = String(Date.now()).slice(-4);
  const suffix = stamp.split("").map((d) => "abcdefghij"[Number(d)]).join("");
  const name = `Budi ${suffix}`;
  const email = `budi.${stamp}.${Date.now()}@example.com`;
  await page.getByRole("button", { name: /daftar akun baru/i }).click();
  await page.locator("#reg-name").waitFor();
  await page.fill("#reg-name", name);
  await page.fill("#reg-email", email);
  await page.fill("#reg-phone", "0812-3456-7890");
  await page.fill("#reg-password", "Rahasia123");
  await page.fill("#reg-confirm", "Rahasia123");
  await shot(page, "sys-register.png");
  await page.getByRole("button", { name: /daftar & masuk ke workspace rider/i }).click();
  await page.waitForURL("**/rider");
  await page.getByRole("heading", { name: /mulai dari motor anda/i }).waitFor();
  await page.waitForTimeout(600);
  await shot(page, "sys-rider-new-empty.png");
  await page.getByRole("button", { name: /keluar dari sistem/i }).click();
  await page.waitForURL("**/masuk");
  await page.getByRole("button", { name: /^Masuk$/i }).waitFor();
});

await run("Login rider demo Raka (email + password) → /rider dengan sidebar", async () => {
  const emailValue = await page.locator("#rider-email").inputValue();
  if (emailValue) throw new Error("Form email harus kosong sebelum akun demo dipilih");
  await page.getByRole("button", { name: /raka@hdservice\.id/i }).click();
  await page.getByRole("button", { name: /masuk ke workspace rider/i }).click();
  const overlay = page.locator(".login-transition-overlay");
  await overlay.waitFor({ timeout: 30000 });
  const overlayStyle = await overlay.evaluate((el) => {
    const s = getComputedStyle(el);
    return { position: s.position, zIndex: s.zIndex, bodyOverflow: getComputedStyle(document.body).overflow };
  });
  if (overlayStyle.position !== "fixed" || overlayStyle.zIndex !== "50") throw new Error(`Overlay tidak fixed z-50: ${JSON.stringify(overlayStyle)}`);
  if (overlayStyle.bodyOverflow !== "hidden") throw new Error(`Scroll tidak terkunci saat overlay aktif: ${overlayStyle.bodyOverflow}`);
  await page.waitForTimeout(700);
  await shot(page, "sys-login-transition-dark.png");
  await page.waitForURL("**/rider");
  await page.getByRole("heading", { name: /selamat datang, raka/i }).waitFor();
  await page.getByRole("navigation", { name: "Navigasi workspace" }).waitFor();
  await page.waitForTimeout(900);
  await shot(page, "sys-rider-dashboard.png");
});

await run("Garasi VIN: model teridentifikasi otomatis dari VIN dan tidak dapat diisi manual", async () => {
  await page.locator("#app-sidebar").getByRole("link", { name: "Garasi VIN", exact: true }).click();
  await page.waitForURL("**/garasi");
  await page.getByRole("heading", { name: /garasi anda/i }).waitFor();
  await page.getByRole("heading", { name: /scan \/ foto stnk/i }).waitFor();
  const stnkInput = page.locator("#stnk-photo");
  if ((await stnkInput.getAttribute("accept")) !== "image/*") throw new Error("Input foto STNK harus menerima gambar");
  await page.fill("#vin", "1HD1GXM16NB677889");
  await page.waitForTimeout(400);
  if ((await page.locator("#model").count()) !== 0 || (await page.locator("#year").count()) !== 0) {
    throw new Error("Kolom data motor tidak boleh tampil sebelum nomor polisi diisi");
  }
  await page.fill("#plateNumber", "B 777 DRF");
  await page.waitForTimeout(300);
  if ((await page.locator("#model").count()) !== 0) {
    throw new Error("Kolom data motor tidak boleh langsung tampil sebelum pengguna memverifikasi VIN & plat");
  }
  await page.getByRole("button", { name: /verifikasi vin & plat/i }).click();
  await page.waitForFunction(() => (document.querySelector("#model")?.value || "") === "Street Bob", { timeout: 6000 });
  if ((await page.locator("#vin").count()) !== 0 || (await page.locator("#plateNumber").count()) !== 0) {
    throw new Error("Kolom VIN/plat harus diganti kolom data motor setelah verifikasi");
  }
  const isReadOnly = await page.locator("#model").evaluate((el) => el.readOnly === true);
  if (!isReadOnly) throw new Error("Input model harus read-only");
  await page.fill("#mileage", "4321");

  // Refresh: draf isian garasi harus dipulihkan pada tahap data motor.
  await page.waitForTimeout(500);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => {
    const model = document.querySelector("#model");
    return model?.value === "Street Bob" && document.body.textContent?.includes("B 777 DRF");
  }, { timeout: 30000 });
  const restoredMileage = await page.locator("#mileage").inputValue();
  if (restoredMileage !== "4321") throw new Error(`Draf mileage tidak dipulihkan: ${restoredMileage}`);
  await page.waitForTimeout(900);
  await shot(page, "sys-garasi-auto-model.png");

  // Simulasi draf sudah ditinggalkan lebih dari 2 menit: refresh berikutnya harus mengosongkan draf.
  await page.evaluate(() => {
    const key = "hd-draft:v1:rider:Raka Pratama:garasi";
    const raw = sessionStorage.getItem(key);
    if (!raw) throw new Error("Draf garasi tidak tersimpan di sessionStorage");
    const parsed = JSON.parse(raw);
    parsed.expiresAt = Date.now() - 1000;
    sessionStorage.setItem(key, JSON.stringify(parsed));
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1200);
  const vinAfterExpiry = await page.locator("#vin").inputValue();
  if (vinAfterExpiry !== "") throw new Error(`Draf kedaluwarsa masih dipulihkan: ${vinAfterExpiry}`);

  // Klik Ubah VIN / plat mengembalikan tahap identitas dengan nilai sebelumnya.
  await page.fill("#vin", "1HD1GXM16NB677889");
  await page.fill("#plateNumber", "B 777 DRF");
  await page.getByRole("button", { name: /verifikasi vin & plat/i }).click();
  await page.waitForFunction(() => (document.querySelector("#model")?.value || "") === "Street Bob", { timeout: 6000 });
  await page.getByRole("button", { name: /ubah vin \/ plat/i }).click();
  await page.waitForFunction(() => document.querySelector("#vin")?.value === "1HD1GXM16NB677889", { timeout: 6000 });
  const plateStillThere = await page.locator("#plateNumber").inputValue();
  if (plateStillThere !== "B 777 DRF") throw new Error(`Nilai plat hilang saat kembali ke identitas: ${plateStillThere}`);
});

await run("Garasi → tombol Booking servis langsung diarahkan ke pilihan dealer & peta", async () => {
  await page.getByRole("link", { name: /^Booking servis .+/i }).first().click();
  await page.waitForURL(/\/booking\?motor=/);
  await page.getByRole("heading", { name: /pilih motor & dealer/i }).waitFor({ timeout: 12000 });
  await page.waitForFunction(() => {
    const fs = document.querySelector("#dealer-picker");
    if (!fs) return false;
    const rect = fs.getBoundingClientRect();
    return rect.top >= -20 && rect.top < window.innerHeight * 0.7;
  }, { timeout: 30000 });
  await page.waitForTimeout(400);
  await shot(page, "sys-booking-dealer-from-garage.png");
});

await run("Sidebar rider → Booking Saya", async () => {
  await page.locator("#app-sidebar").getByRole("link", { name: "Booking Saya", exact: true }).click();
  await page.waitForURL("**/rider/booking");
  await page.getByRole("tab", { name: /^Aktif/i }).waitFor();
  await page.waitForTimeout(700);
  await shot(page, "sys-rider-bookings.png");
});

await run("Booking Servis: peta dealer + rekomendasi dari kota tempat tinggal + pilih dealer", async () => {
  await page.locator("#app-sidebar").getByRole("link", { name: "Booking Servis", exact: true }).click();
  await page.waitForURL("**/booking");
  await page.getByRole("heading", { name: /pilih motor & dealer/i }).waitFor();
  await page.locator("#motor-select-trigger").click();
  const motorListbox = page.getByRole("listbox", { name: /daftar motor di garasi/i });
  await motorListbox.waitFor();
  const optionCount = await motorListbox.getByRole("option").count();
  if (optionCount !== 2) throw new Error(`Dropdown motor harus menampilkan 2 motor terdaftar, dapat ${optionCount}`);
  await page.waitForTimeout(250);
  await shot(page, "sys-booking-motor-dropdown.png");
  await motorListbox.locator('button[role="option"]:not([disabled])').first().click();
  await page.waitForFunction(() => {
    const fs = document.querySelector("#dealer-picker");
    if (!fs) return false;
    const rect = fs.getBoundingClientRect();
    return rect.top >= -20 && rect.top < window.innerHeight * 0.7;
  }, { timeout: 8000 });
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
  const collapsedCount = await dealerList.getByRole("button").count();
  if (collapsedCount > 3) throw new Error(`Daftar rekomendasi harus maksimal 3 item sebelum diperluas, dapat ${collapsedCount}`);
  await page.getByRole("button", { name: /lihat lebih banyak/i }).click();
  await page.waitForFunction(() => document.querySelectorAll('ul[aria-label="Daftar dealer resmi tujuan servis"] button').length > 3, { timeout: 5000 });
  await page.getByRole("button", { name: /tampilkan lebih sedikit/i }).click();
  await page.waitForFunction(() => document.querySelectorAll('ul[aria-label="Daftar dealer resmi tujuan servis"] button').length <= 3, { timeout: 5000 });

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
  await page.waitForTimeout(400);
  const selected = await dealerList.getByRole("button", { name: /Indomobil Jakarta/i }).getAttribute("aria-pressed");
  if (selected !== "true") throw new Error("Dealer dari daftar peta tidak terpilih");
  await page.waitForTimeout(1000);
  const selectedMap = await readMap();
  if (!(selectedMap.zoom >= 11.5 && Math.abs(selectedMap.lat - -6.2425) < 0.2)) {
    throw new Error(`Peta tidak fokus ke dealer terpilih: ${JSON.stringify(selectedMap)}`);
  }
  await shot(page, "sys-booking.png");

  // Refresh: pilihan dealer pada wizard booking harus dipulihkan dari draf.
  await page.waitForTimeout(500);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: /pilih motor & dealer/i }).waitFor({ timeout: 12000 });
  await page.waitForFunction(() => {
    const list = document.querySelector('ul[aria-label="Daftar dealer resmi tujuan servis"]');
    const btn = Array.from(list?.querySelectorAll("button") || []).find((b) => /Indomobil Jakarta/i.test(b.textContent || ""));
    return btn?.getAttribute("aria-pressed") === "true";
  }, { timeout: 12000 });

  // Tombol "Kembali ke area saya" mengembalikan peta ke area tempat tinggal.
  await page.getByRole("button", { name: /kembali ke area saya/i }).click();
  await page.waitForFunction(() => {
    const map = document.querySelector(".leaflet-container");
    const lat = Number(map?.getAttribute("data-map-lat") || 0);
    const zoom = Number(map?.getAttribute("data-map-zoom") || 0);
    return zoom >= 10.5 && Math.abs(lat - -6.2615) < 0.25;
  }, { timeout: 30000 });
});

await run("Paket servis berupa dropdown dengan detail harga & durasi", async () => {
  const dealerList = page.getByRole("list", { name: "Daftar dealer resmi tujuan servis" });
  await dealerList.getByRole("button", { name: /Indomobil Jakarta/i }).click();
  await page.getByRole("button", { name: /lanjut pilih layanan/i }).click();
  await page.getByRole("heading", { name: /pilih layanan & jadwal/i }).waitFor();
  await page.locator("#service-select-trigger").click();
  const serviceList = page.getByRole("listbox", { name: /daftar paket servis/i });
  await serviceList.waitFor();
  const serviceCount = await serviceList.getByRole("option").count();
  if (serviceCount !== 5) throw new Error(`Dropdown paket servis harus menampilkan 5 layanan, dapat ${serviceCount}`);
  await page.waitForTimeout(250);
  await shot(page, "sys-booking-service-dropdown.png");
  await serviceList.getByRole("option", { name: /Servis Berkala/i }).click();
  const triggerText = (await page.locator("#service-select-trigger").innerText()).replace(/\s+/g, " ");
  if (!/Servis Berkala/i.test(triggerText) || !/2\.635\.000/.test(triggerText) || !/120 menit/i.test(triggerText)) {
    throw new Error(`Detail paket terpilih tidak lengkap: ${triggerText}`);
  }
  const mergedFieldset = page.locator("fieldset", { has: page.locator("#booking-date") });
  // Tunggu data ketersediaan selesai dimuat (bukan tidur tetap) sebelum memeriksa chip gelombang.
  await mergedFieldset.locator("button.chip").first().waitFor({ timeout: 25000 });
  const bookingBody = await page.locator("body").innerText();
  if (/3\. Gelombang jam mulai/i.test(bookingBody)) throw new Error("Section gelombang terpisah seharusnya sudah dihapus");
  if (/Pilih salah satu gelombang jam mulai/i.test(bookingBody)) throw new Error("Teks petunjuk gelombang lama masih tampil");
  if (/Pilih layanan dan tanggal terlebih dahulu untuk melihat gelombang jam mulai/i.test(bookingBody)) throw new Error("Teks placeholder gelombang lama masih tampil");
  if (/Bengkel buka \d{2}:\d{2}/i.test(bookingBody)) throw new Error("Kotak keterangan tanggal/jam buka lama masih tampil");
  await mergedFieldset.getByText(/2\. Tanggal kedatangan & gelombang jam mulai/i).waitFor();
  if ((await mergedFieldset.locator("button.chip").count()) === 0) throw new Error("Gelombang jam mulai harus berada di fieldset tanggal yang sama");
  await shot(page, "sys-booking-service-selected.png");
});

await run("Peta Dealer: daftar dealer menjadi carousel horizontal dengan panah & filter", async () => {
  await page.locator("#app-sidebar").getByRole("link", { name: "Peta Dealer", exact: true }).click();
  await page.waitForURL("**/dealer");
  await page.getByRole("heading", { name: /peta dealer/i }).waitFor();
  await page.getByText("1 / 6", { exact: true }).waitFor();
  const prevBtn = page.getByRole("button", { name: "Dealer sebelumnya" });
  const nextBtn = page.getByRole("button", { name: "Dealer berikutnya" });
  if (!(await prevBtn.isDisabled())) throw new Error("Tombol dealer sebelumnya harus disabled di kartu pertama");
  await nextBtn.click();
  await page.getByText("2 / 6", { exact: true }).waitFor();
  const trackTransform = await page.locator('[aria-roledescription="carousel"] ul').evaluate((el) => el.style.transform);
  if (!trackTransform.includes("-100%")) throw new Error(`Track carousel tidak bergeser: ${trackTransform}`);
  await page.waitForTimeout(450);
  await shot(page, "sys-dealer-carousel.png");
  await page.fill("#dealer-search", "Bali");
  await page.getByText("1 / 1", { exact: true }).waitFor({ timeout: 12000 });
  if (!(await nextBtn.isDisabled())) throw new Error("Tombol berikutnya harus disabled saat hanya 1 hasil filter");
  if (!(await prevBtn.isDisabled())) throw new Error("Tombol sebelumnya harus disabled saat hanya 1 hasil filter");
  await page.fill("#dealer-search", "");
  await page.getByText("1 / 6", { exact: true }).waitFor({ timeout: 12000 });
});

await run("Detail booking rider CONFIRMED menampilkan QR check-in", async () => {
  await page.locator("#app-sidebar").getByRole("link", { name: "Booking Saya", exact: true }).click();
  await page.waitForURL("**/rider/booking");
  await page.getByRole("link", { name: /lihat detail/i }).first().click();
  await page.waitForURL(/\/rider\/booking\//);
  await page.locator('img[alt^="QR check-in booking"]').waitFor({ timeout: 30000 });
  await page.waitForTimeout(500);
  await shot(page, "sys-rider-booking-qr.png");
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

await run("Rider membatalkan booking CONFIRMED miliknya beserta alasan", async () => {
  if (!fixtureCancelBookingId) throw new Error("Fixture booking untuk pembatalan rider tidak tersedia");
  await page.goto(`${BASE}/rider/booking/${fixtureCancelBookingId}`, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: /diagnosa & custom check/i }).waitFor({ timeout: 20000 });
  await page.getByRole("button", { name: /batalkan booking/i }).click();
  await page.locator("#rider-cancel-reason").waitFor();
  await page.fill("#rider-cancel-reason", "Salah pilih jadwal servis.");
  await page.getByRole("button", { name: /ya, batalkan booking/i }).click();
  await page.getByRole("heading", { name: /booking dibatalkan/i }).first().waitFor({ timeout: 30000 });
  const body = await page.locator("body").innerText();
  if (!/Salah pilih jadwal servis\./.test(body)) throw new Error("Alasan pembatalan rider tidak tampil di detail booking");
  await page.waitForTimeout(400);
  await shot(page, "sys-rider-booking-cancelled.png");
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
  await page.getByRole("heading", { name: /7 hari ke depan/i }).waitFor();
  await page.waitForTimeout(900);
  await shot(page, "sys-admin-overview.png", true);
});

await run("Sidebar admin → Antrean Booking + filter status Terkonfirmasi", async () => {
  await page.locator("#app-sidebar").getByRole("link", { name: "Antrean Booking", exact: true }).click();
  await page.waitForURL("**/admin/antrean");
  await page.getByRole("heading", { name: /antrean booking/i }).first().waitFor();
  const sidebarText = await page.locator("#app-sidebar").innerText();
  if (/stok suku cadang/i.test(sidebarText)) throw new Error("Menu stok masih tampil di sidebar admin");
  await page.getByRole("button", { name: /terkonfirmasi/i }).click();
  await page.waitForURL(/status=CONFIRMED/);
  await page.waitForTimeout(500);
  await shot(page, "sys-admin-queue.png");
});

await run("Admin buka detail booking Terkonfirmasi: Mulai dikerjakan / Batalkan tersedia", async () => {
  await page.getByRole("link", { name: /kelola/i }).first().click();
  await page.waitForURL(/\/admin\/order\//);
  const startBtn = page.getByRole("button", { name: /mulai dikerjakan/i });
  await startBtn.waitFor();
  if (!(await startBtn.isDisabled())) throw new Error("Tombol Mulai dikerjakan harus disabled sebelum QR check-in diverifikasi");
  await page.getByRole("button", { name: /batalkan booking/i }).waitFor();
  if ((await page.getByRole("button", { name: /konfirmasi booking/i }).count()) !== 0) throw new Error("Tombol konfirmasi booking seharusnya sudah dihapus");
  if ((await page.getByRole("button", { name: /alasan pending/i }).count()) !== 0) throw new Error("Tombol pending seharusnya sudah dihapus");

  // Refresh: draf alasan admin harus dipulihkan.
  const draftReason = "Suku cadang kampas rem sedang tidak tersedia di dealer.";
  await page.fill("#decision-reason", draftReason);
  await page.waitForTimeout(600);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction((expected) => document.querySelector("#decision-reason")?.value === expected, draftReason, { timeout: 12000 });
  await page.waitForTimeout(400);

  const bodyText = await page.locator("body").innerText();
  if (/stok part|cabang alternatif|aging wip/i.test(bodyText)) throw new Error("Konten stok lama masih tampil di detail booking");
  await page.waitForTimeout(500);
  await shot(page, "sys-admin-order.png", true);
});

await run("Admin verifikasi QR → tombol Mulai dikerjakan aktif → status Sedang dikerjakan", async () => {
  if (!fixtureBookingCode) throw new Error("Fixture booking code tidak tersedia");
  await page.locator("#app-sidebar").getByRole("link", { name: "Ringkasan Dealer", exact: true }).click();
  await page.waitForURL("**/admin");
  await page.getByRole("button", { name: /scan qr check-in/i }).click();
  await page.getByRole("heading", { name: /scan qr check-in/i }).waitFor();
  await page.fill("#checkin-manual-code", fixtureBookingCode);
  await page.getByRole("dialog").getByRole("button", { name: /^Check-in$/i }).click();
  await page.waitForURL(/\/admin\/order\//);
  const startBtn = page.getByRole("button", { name: /mulai dikerjakan/i });
  await startBtn.waitFor({ timeout: 30000 });
  await page.waitForFunction(() => {
    const btn = Array.from(document.querySelectorAll("button")).find((b) => /mulai dikerjakan/i.test(b.textContent || ""));
    return Boolean(btn && !btn.disabled);
  }, { timeout: 30000 });
  const confirmedBody = await page.locator("body").innerText();
  if (!/QR check-in rider terverifikasi/i.test(confirmedBody)) throw new Error("Banner QR check-in terverifikasi tidak tampil");
  await startBtn.click();
  await page.getByRole("button", { name: /selesaikan servis/i }).waitFor({ timeout: 30000 });
  const body = await page.locator("body").innerText();
  if (!/Sedang dikerjakan/i.test(body)) throw new Error("Status booking tidak berubah menjadi Sedang dikerjakan setelah klik Mulai dikerjakan");
  await shot(page, "sys-admin-order-in-progress.png", true);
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
  const mobileOverlay = mobile.page.locator(".login-transition-overlay");
  await mobileOverlay.waitFor({ timeout: 30000 });
  const lightBg = await mobileOverlay.evaluate((el) => getComputedStyle(el).getPropertyValue("--lt-bg").trim());
  if (lightBg.toLowerCase() !== "#faf8f4") throw new Error(`Overlay light mode memakai token salah: ${lightBg}`);
  await mobile.page.waitForTimeout(600);
  await shot(mobile.page, "sys-login-transition-light-mobile.png");
  await mobile.page.waitForURL("**/admin");
  await mobile.page.waitForTimeout(800);
  await shot(mobile.page, "sys-admin-mobile.png");
  await mobile.page.getByRole("button", { name: /buka menu navigasi/i }).click();
  await mobile.page.waitForTimeout(400);
  await shot(mobile.page, "sys-admin-mobile-nav.png");
  const sidebarVisible = await mobile.page.locator("#app-sidebar").evaluate((el) => el.getBoundingClientRect().x >= 0);
  if (!sidebarVisible) throw new Error("Drawer sidebar tidak terbuka");
  await mobile.page.locator("#app-sidebar").getByRole("link", { name: "Antrean Booking", exact: true }).click();
  await mobile.page.waitForURL("**/admin/antrean");
  await mobile.page.getByRole("heading", { name: /antrean booking/i }).first().waitFor();
  await mobile.page.waitForTimeout(600);
  await shot(mobile.page, "sys-admin-queue-mobile.png");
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
