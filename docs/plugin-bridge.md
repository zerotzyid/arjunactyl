# Dokumentasi Bridge Plugin arjunactyl

Setiap permintaan dari proxy `/api/plugins/[pluginId]/...` atau health check (`GET <target>/__health`) ke server plugin eksternal ditandatangani menggunakan HMAC-SHA256.

## Header yang Dikirim

| Header | Keterangan |
|---|---|
| `X-Arjuna-Plugin` | ID plugin di panel |
| `X-Arjuna-User` | ID pengguna yang memanggil |
| `X-Arjuna-Role` | Role pengguna (`admin`, `user`, dll.) |
| `X-Arjuna-Timestamp` | Unix timestamp dalam detik |
| `X-Arjuna-Signature` | Hex `HMAC-SHA256(secret, timestamp + "." + method + "." + path + "." + sha256(body))` |

Tolak permintaan jika `|now - X-Arjuna-Timestamp| > 300` detik untuk mencegah replay attack.

## Verifikasi Signature (Node.js)

```js
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export function verifyArjuna(req, rawBody, secret) {
  const ts = req.headers["x-arjuna-timestamp"];
  const sig = req.headers["x-arjuna-signature"];
  if (!ts || !sig || Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false;
  const bodyHash = createHash("sha256").update(rawBody).digest("hex");
  const msg = `${ts}.${req.method.toUpperCase()}.${req.path}.${bodyHash}`;
  const expected = createHmac("sha256", secret).update(msg).digest("hex");
  return expected.length === sig.length && timingSafeEqual(Buffer.from(expected), Buffer.from(sig));
}
```

## Verifikasi Signature (PHP)

```php
function verifyArjuna(string $secret, string $rawBody): bool {
  $ts = $_SERVER['HTTP_X_ARJUNA_TIMESTAMP'] ?? '';
  $sig = $_SERVER['HTTP_X_ARJUNA_SIGNATURE'] ?? '';
  if (!$ts || !$sig || abs(time() - (int)$ts) > 300) return false;
  $path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
  $msg = "{$ts}." . strtoupper($_SERVER['REQUEST_METHOD']) . ".{$path}." . hash('sha256', $rawBody);
  $expected = hash_hmac('sha256', $msg, $secret);
  return hash_equals($expected, $sig);
}
```

## Kode Error Proxy

| HTTP | Kode | Penyebab |
|---|---|---|
| `401` | `UNAUTHORIZED` | Sesi pengguna belum login |
| `403` | `FORBIDDEN` | Plugin khusus admin diakses oleh pengguna biasa |
| `403` | `BRIDGE_SSRF_BLOCKED` | Target IP termasuk loopback, link-local, atau jaringan privat |
| `404` | `PLUGIN_NOT_FOUND` | Plugin tidak ditemukan atau nonaktif |
| `413` | `PAYLOAD_TOO_LARGE` | Ukuran body melebihi 1 MB |
| `429` | `RATE_LIMITED` | Melebihi batas permintaan per menit |
| `502` | `BRIDGE_UNREACHABLE` | Upstream bridge tidak dapat dihubungi |
| `504` | `BRIDGE_TIMEOUT` | Upstream bridge melebihi batas waktu 10 detik |
