# Panduan Plugin Pembayaran QRIS — arjunactyl

arjunactyl memakai arsitektur **Plugin Payment Adapter** (`packages/payments/src/plugin.ts`) sehingga penyedia QRIS bisa dipasang, diaktifkan, dan dikonfigurasi langsung dari panel Admin tanpa mengubah kode inti billing.

## Plugin QRIS Bawaan

| ID Plugin | Penyedia | Status | Keterangan |
| --- | --- | --- | --- |
| `midtrans` | Midtrans QRIS | Siap pakai penuh | Core API `/v2/charge` (`payment_type: "qris"`), `/v2/{id}/status`, `/v2/{id}/cancel`, verifikasi SHA-512, Sandbox & Produksi |
| `pixpayz` | Pixpayz QRIS | Siap pakai penuh | `/api/createinvoice`, `/api/checkinvoice`, webhook `deposit.paid` / `deposit.expired` + verifikasi ulang status |
| `tako` | Tako QRIS | Siap aktif (endpoint dapat disesuaikan) | Bearer API Key + webhook `payment.success` HMAC-SHA256, Base URL & path endpoint bisa diatur di Admin |
| `mustikapayment` | MustikaPayment QRIS | Siap aktif (endpoint dapat disesuaikan) | API Key + Merchant ID + callback HMAC/token, Base URL & path create/status bisa diatur di Admin |
| `payinaja` | Payinaja QRIS | Siap aktif (endpoint dapat disesuaikan) | API Key + Merchant ID + callback HMAC/token, Base URL & path create/status bisa diatur di Admin |

## URL Webhook

Setiap plugin otomatis menerima webhook di:

```text
POST https://<domain-panel>/api/billing/webhook/<id-plugin>
```

Contoh:
- Midtrans: `/api/billing/webhook/midtrans`
- Pixpayz: `/api/billing/webhook/pixpayz`
- Tako: `/api/billing/webhook/tako`
- MustikaPayment: `/api/billing/webhook/mustikapayment`
- Payinaja: `/api/billing/webhook/payinaja`

### Aturan Keamanan Pembayaran (PRD 10.5)
1. Signature/secret webhook selalu diverifikasi dengan perbandingan timing-safe.
2. Untuk plugin dengan `requiresStatusCheck: true`, panel **wajib** memanggil `getStatus()` ke penyedia dan mencocokkan nominal sebelum mengkreditkan saldo.
3. Transaksi yang diproses bersifat **idempoten** (transaksi pending dikunci secara atomik di database sehingga webhook ganda tidak pernah mengkreditkan saldo dua kali).
4. Cadangan **polling rekonsiliasi** tersedia otomatis di modal QRIS pelanggan (`checkTopupStatus`) serta endpoint admin (`reconcilePendingPayments`).

## Membuat Plugin Komunitas Baru

1. Buat file baru di `packages/payments/src/plugins/<nama-plugin>.ts` yang mengimplementasikan interface `PaymentPlugin`:
   - `createCharge(config, input)`
   - `getStatus(config, providerTransactionId)`
   - `verifyWebhook(ctx)`
   - `cancel?(config, providerTransactionId)`
2. Daftarkan plugin di `packages/payments/src/registry.ts`:
   ```ts
   import { myQrisPlugin } from "./plugins/my-qris";
   registerPaymentPlugin(myQrisPlugin);
   ```
3. Field konfigurasi (`configFields`) otomatis tampil di **Admin → Billing → Payment Gateways** tanpa perlu mengubah kode UI.
