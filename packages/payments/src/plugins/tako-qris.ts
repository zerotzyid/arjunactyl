import { existsSync } from "node:fs";
import jsQR from "jsqr";
// @ts-expect-error pngjs does not ship TypeScript declarations
import { PNG } from "pngjs";
import puppeteer from "puppeteer-core";

interface PngImage {
  width: number;
  height: number;
  data: Buffer;
}

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const BROWSER_UA =
  "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36";

function crc16Ccitt(str: string): string {
  let crc = 0xffff;
  for (let i = 0; i < str.length; i++) {
    crc ^= str.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      crc = (crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

/** Validasi struktur TLV QRIS + checksum CRC16-CCITT (tag 63). */
export function isValidQris(qris: string): boolean {
  if (typeof qris !== "string" || !qris.startsWith("000201") || qris.length < 30) {
    return false;
  }
  let pos = 0;
  let has63 = false;
  while (pos + 4 <= qris.length) {
    const tag = qris.slice(pos, pos + 2);
    const len = Number.parseInt(qris.slice(pos + 2, pos + 4), 10);
    if (!Number.isFinite(len) || len < 0 || pos + 4 + len > qris.length) {
      return false;
    }
    const val = qris.slice(pos + 4, pos + 4 + len);
    pos += 4 + len;
    if (tag === "63" && len === 4 && pos === qris.length) {
      has63 = true;
      const expected = crc16Ccitt(qris.slice(0, -4));
      return val.toUpperCase() === expected;
    }
  }
  return has63;
}

/** Cari string QRIS yang valid di dalam teks bebas. */
export function findQrisInText(text: string): string | null {
  if (typeof text !== "string" || text.length < 30) return null;
  let start = text.indexOf("000201");
  while (start !== -1) {
    let end = text.indexOf("6304", start + 20);
    while (end !== -1 && end - start < 1000) {
      const cand = text.slice(start, end + 8);
      if (isValidQris(cand)) {
        return cand.slice(0, -4) + cand.slice(-4).toUpperCase();
      }
      end = text.indexOf("6304", end + 1);
    }
    start = text.indexOf("000201", start + 6);
  }
  return null;
}

/** Cari string QRIS dari teks HTML/JSON/URL-encoded. */
export function findQrisInAny(raw: string): string | null {
  if (typeof raw !== "string") return null;
  const direct = findQrisInText(raw);
  if (direct) return direct;

  const unescaped = raw
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, h: string) =>
      String.fromCharCode(Number.parseInt(h, 16)),
    )
    .replace(/\\\//g, "/");
  if (unescaped !== raw) {
    const q = findQrisInText(unescaped);
    if (q) return q;
  }

  if (/%[0-9A-Fa-f]{2}/.test(raw)) {
    try {
      const q = findQrisInText(decodeURIComponent(raw));
      if (q) return q;
    } catch {
      // bukan URL-encoded valid
    }
  }
  return null;
}

function stretchContrast(png: PngImage): Uint8ClampedArray {
  const { width, height, data } = png;
  const lum = new Uint8Array(width * height);
  let min = 255;
  let max = 0;
  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    const l = Math.floor(((data[i] ?? 255) * 299 + (data[i + 1] ?? 255) * 587 + (data[i + 2] ?? 255) * 114) / 1000);
    lum[p] = l;
    if (l < min) min = l;
    if (l > max) max = l;
  }
  const range = Math.max(1, max - min);
  const out = new Uint8ClampedArray(data.length);
  for (let i = 0, p = 0; i < out.length; i += 4, p++) {
    const v = Math.floor((((lum[p] ?? 255) - min) * 255) / range);
    out[i] = v;
    out[i + 1] = v;
    out[i + 2] = v;
    out[i + 3] = 255;
  }
  return out;
}

function resizeSquarePng(png: PngImage, targetSize: number): PngImage {
  const out = new PNG({ width: targetSize, height: targetSize }) as PngImage;
  for (let y = 0; y < targetSize; y++) {
    const sy = Math.floor((y * png.height) / targetSize);
    for (let x = 0; x < targetSize; x++) {
      const sx = Math.floor((x * png.width) / targetSize);
      const srcIdx = (sy * png.width + sx) * 4;
      const dstIdx = (y * targetSize + x) * 4;
      out.data[dstIdx] = png.data[srcIdx] ?? 255;
      out.data[dstIdx + 1] = png.data[srcIdx + 1] ?? 255;
      out.data[dstIdx + 2] = png.data[srcIdx + 2] ?? 255;
      out.data[dstIdx + 3] = png.data[srcIdx + 3] ?? 255;
    }
  }
  return out;
}

function tryDecodePng(png: PngImage): string | null {
  const raw = new Uint8ClampedArray(png.data.buffer, png.data.byteOffset, png.data.length);
  const c1 = jsQR(raw, png.width, png.height, { inversionAttempts: "attemptBoth" });
  if (c1?.data && isValidQris(c1.data)) return c1.data;

  const stretched = stretchContrast(png);
  const c2 = jsQR(stretched, png.width, png.height, { inversionAttempts: "attemptBoth" });
  if (c2?.data && isValidQris(c2.data)) return c2.data;
  return null;
}

/** Decode string QRIS dari buffer gambar PNG menggunakan pngjs + jsqr. */
export function decodeQrisFromPng(buf: Buffer): string | null {
  if (!Buffer.isBuffer(buf) || buf.length < 8 || !buf.subarray(0, 8).equals(PNG_SIGNATURE)) {
    return null;
  }
  let png: PngImage;
  try {
    png = PNG.sync.read(buf) as PngImage;
  } catch {
    return null;
  }
  const direct = tryDecodePng(png);
  if (direct) return direct;

  if (png.width === png.height && png.width * 2 <= 2400) {
    return tryDecodePng(resizeSquarePng(png, png.width * 2));
  }
  return null;
}

export interface ExtractedQrisResult {
  qrisString?: string;
  qrisImageUrl?: string;
}

async function extractQrisFast(paymentUrl: string): Promise<ExtractedQrisResult | null> {
  try {
    const res = await fetch(paymentUrl, {
      headers: {
        "User-Agent": BROWSER_UA,
        Accept: "text/html,application/xhtml+xml,image/png,application/json;q=0.9,*/*;q=0.8",
        "Accept-Language": "id-ID,id;q=0.9,en;q=0.8",
      },
      redirect: "follow",
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    const fromPng = decodeQrisFromPng(buf);
    if (fromPng) {
      return { qrisString: fromPng, qrisImageUrl: res.url || paymentUrl };
    }
    const text = buf.toString("utf8");
    const fromText = findQrisInAny(text);
    if (fromText) return { qrisString: fromText };

    for (const m of text.matchAll(/data:image\/png;base64,([A-Za-z0-9+/=]{200,})/g)) {
      const decoded = decodeQrisFromPng(Buffer.from(m[1] ?? "", "base64"));
      if (decoded) return { qrisString: decoded };
    }

    const imgUrls = new Set<string>();
    for (const m of text.matchAll(/<img[^>]+?(?:src|data-src)=["']([^"']+)["']/gi)) {
      const rawUrl = (m[1] ?? "").replace(/&amp;/gi, "&");
      if (!rawUrl || rawUrl.startsWith("data:")) continue;
      try {
        imgUrls.add(new URL(rawUrl, res.url || paymentUrl).href);
      } catch {
        // abaikan
      }
    }
    for (const imgUrl of [...imgUrls].slice(0, 6)) {
      try {
        const imgRes = await fetch(imgUrl, {
          headers: { "User-Agent": BROWSER_UA, Referer: res.url || paymentUrl },
          signal: AbortSignal.timeout(4000),
        });
        if (!imgRes.ok) continue;
        const decoded = decodeQrisFromPng(Buffer.from(await imgRes.arrayBuffer()));
        if (decoded) return { qrisString: decoded, qrisImageUrl: imgUrl };
      } catch {
        // abaikan
      }
    }
  } catch {
    // lanjut ke fallback Chromium
  }
  return null;
}

function resolveChromiumExecutable(): string | undefined {
  const candidates = [
    process.env.PUPPETEER_EXECUTABLE_PATH,
    process.env.CHROMIUM_PATH,
    "/usr/bin/chromium-browser",
    "/usr/bin/chromium",
    "/usr/bin/google-chrome",
  ];
  return candidates.find((p): p is string => Boolean(p && existsSync(p)));
}

/**
 * Fallback Chromium headless ringan untuk merender halaman bayar Tako (Next.js/SPA)
 * dan mengekstrak string QRIS dari network response, <img>, <canvas>, atau screenshot elemen QR.
 */
async function extractQrisWithChromium(paymentUrl: string): Promise<ExtractedQrisResult | null> {
  const executablePath = resolveChromiumExecutable();
  if (!executablePath) return null;

  let browser: Awaited<ReturnType<typeof puppeteer.launch>> | null = null;
  try {
    browser = await puppeteer.launch({
      executablePath,
      headless: true,
      defaultViewport: { width: 420, height: 760, deviceScaleFactor: 2 },
      args: [
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--disable-dev-shm-usage",
        "--disable-gpu",
        "--no-zygote",
        "--disable-extensions",
        "--disable-background-networking",
        "--disable-sync",
        "--mute-audio",
      ],
    });

    const page = await browser.newPage();
    await page.setUserAgent(BROWSER_UA);
    await page.setRequestInterception(true);
    page.on("request", (req) => {
      const type = req.resourceType();
      if (type === "font" || type === "media") {
        void req.abort();
      } else {
        void req.continue();
      }
    });

    let foundQris: string | null = null;
    let foundImgUrl: string | undefined;

    page.on("response", async (res) => {
      if (foundQris) return;
      try {
        const ct = res.headers()["content-type"] ?? "";
        if (ct.includes("image/png")) {
          const buf = await res.buffer();
          const q = decodeQrisFromPng(buf);
          if (q) {
            foundQris = q;
            foundImgUrl = res.url();
          }
          return;
        }
        if (ct.includes("json") || ct.includes("text")) {
          const body = await res.text();
          const q = findQrisInAny(body);
          if (q) foundQris = q;
        }
      } catch {
        // abaikan response yang tidak bisa dibaca
      }
    });

    await page.goto(paymentUrl, { waitUntil: "domcontentloaded", timeout: 15000 });

    const deadline = Date.now() + 9000;
    while (!foundQris && Date.now() < deadline) {
      const domData = await page.evaluate(() => {
        const text = document.body?.innerText ?? "";
        const imgs = Array.from(document.querySelectorAll("img"))
          .map((img) => img.src)
          .filter(Boolean);
        const canvases = Array.from(document.querySelectorAll("canvas"))
          .filter((c) => c.width >= 100 && c.height >= 100)
          .map((c) => {
            try {
              return c.toDataURL("image/png");
            } catch {
              return "";
            }
          })
          .filter(Boolean);
        return { text, imgs, canvases };
      });

      const fromText = findQrisInAny(domData.text);
      if (fromText) {
        foundQris = fromText;
        break;
      }

      for (const dataUrl of [...domData.imgs, ...domData.canvases]) {
        if (!dataUrl.startsWith("data:image/png;base64,")) continue;
        const b64 = dataUrl.split(",")[1];
        if (!b64) continue;
        const decoded = decodeQrisFromPng(Buffer.from(b64, "base64"));
        if (decoded) {
          foundQris = decoded;
          foundImgUrl = dataUrl;
          break;
        }
      }
      if (foundQris) break;

      const qrElements = await page.$$("canvas, svg, img");
      for (const el of qrElements.slice(0, 6)) {
        try {
          const box = await el.boundingBox();
          if (!box || box.width < 100 || box.height < 100) continue;
          const shot = Buffer.from(await el.screenshot({ type: "png" }));
          const decoded = decodeQrisFromPng(shot);
          if (decoded) {
            foundQris = decoded;
            break;
          }
        } catch {
          // abaikan elemen yang belum siap
        }
      }
      if (foundQris) break;

      await new Promise((r) => setTimeout(r, 400));
    }

    if (!foundQris) {
      try {
        const fullShot = Buffer.from(await page.screenshot({ type: "png" }));
        const decoded = decodeQrisFromPng(fullShot);
        if (decoded) foundQris = decoded;
      } catch {
        // abaikan
      }
    }

    return foundQris ? { qrisString: foundQris, qrisImageUrl: foundImgUrl } : null;
  } catch {
    return null;
  } finally {
    await browser?.close().catch(() => {});
  }
}

/** Ekstrak string QRIS dari paymentUrl Tako (HTTP fast-path, lalu Chromium ringan). */
export async function extractTakoQris(paymentUrl?: string): Promise<ExtractedQrisResult> {
  if (!paymentUrl) return {};
  const fast = await extractQrisFast(paymentUrl);
  if (fast?.qrisString) return fast;

  const browserRes = await extractQrisWithChromium(paymentUrl);
  return browserRes ?? {};
}
