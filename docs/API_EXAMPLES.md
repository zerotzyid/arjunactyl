# Contoh Klien REST API v1 — arjunactyl (`FR-I4`)

Base URL API v1:
- Dokumentasi interaktif: `https://<domain-panel>/api/v1`
- Skema OpenAPI JSON: `https://<domain-panel>/api/v1/spec.json`

Autentikasi menggunakan API Key dari menu **Akun → API Keys** (`x-api-key: <token>`).

---

## 1. Node.js (`fetch`, Node 18+)

```js
const BASE_URL = "https://panel.contoh.id/api/v1";
const API_KEY = process.env.ARJUNACTYL_API_KEY;

async function api(path, body) {
  const res = await fetch(`${BASE_URL}${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": API_KEY,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${await res.text()}`);
  return res.json();
}

// Daftar server milik akun
const servers = await api("/servers/list");
console.log("Server:", servers);

// Kirim aksi power (start | stop | restart | kill)
if (servers[0]) {
  await api("/servers/power", {
    serverId: servers[0].uuid,
    action: "restart",
  });
  console.log("Server di-restart!");
}
```

---

## 2. Python (`requests`)

```python
import os
import requests

BASE_URL = "https://panel.contoh.id/api/v1"
HEADERS = {
    "Content-Type": "application/json",
    "x-api-key": os.environ["ARJUNACTYL_API_KEY"],
}

# Daftar server
res = requests.get(f"{BASE_URL}/servers/list", headers=HEADERS, timeout=10)
res.raise_for_status()
servers = res.json()
print("Jumlah server:", len(servers))

# Cek saldo wallet
wallet = requests.get(f"{BASE_URL}/billing/getWallet", headers=HEADERS, timeout=10).json()
print("Saldo (IDR):", wallet["balanceCents"] / 100)
```

---

## 3. Verifikasi Outgoing Webhook HMAC (`Node.js`)

```js
import { createHmac, timingSafeEqual } from "crypto";

export function verifyArjunactylWebhook(rawBody, signatureHeader, secret) {
  const expected = "sha256=" + createHmac("sha256", secret).update(rawBody).digest("hex");
  const a = Buffer.from(signatureHeader || "");
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
```
