# arjunactyl

Panel manajemen server open-source untuk pasar Indonesia — fork dari [Struxa](https://github.com/struxadotcloud/struxa) (lisensi MIT), dengan tema bawaan **Nusantara**.

*Open-source server management panel tailored for Indonesia — forked from Struxa (MIT), featuring the **Nusantara** default theme.*

## Instalasi Otomatis (Auto-Installer)

Jalankan perintah berikut sebagai `root` (`sudo`) pada Ubuntu / Debian LTS:

```bash
bash <(curl -fsSL https://raw.githubusercontent.com/zerotzyid/arjunactyl/main/install.sh)
```

Installer akan otomatis memasang Docker, membangun dashboard, mengonfigurasi `.env.prod`, Nginx + SSL Let's Encrypt, membuat akun admin, serta menautkan **Wings Node** secara otomatis (**Node Auto-Hijau**).

Untuk menghapus instalasi:

```bash
bash <(curl -fsSL https://raw.githubusercontent.com/zerotzyid/arjunactyl/main/install.sh) --uninstall
```

## Identitas & Tema Nusantara
- **Tema bawaan:** Nusantara (gelap sebagai bawaan, mendukung mode terang, mobile-first 390 px → desktop 1024 px+).
- **Tipografi:** `Plus Jakarta Sans` (UI) & `JetBrains Mono` (console dan alamat server).
- **Bahasa:** Bahasa Indonesia (`id`, bawaan) dan Inggris (`en`), terpisah di `apps/web/messages/`.
- **Atribusi & Lisensi:** MIT License — mempertahankan notice asli `Copyright (c) Disaster Limited` (Struxa).

## Dokumentasi Fork
- [AUDIT_FASE_0.md](./AUDIT_FASE_0.md) — Laporan audit arsitektur Struxa v1.2.3 dan keputusan fork.
- [DIVERGENCE.md](./DIVERGENCE.md) — Daftar titik divergensi dari upstream Struxa.
- [SECURITY.md](./SECURITY.md) — Kebijakan pelaporan kerentanan.

## Build Dashboard Docker
```bash
docker build -f apps/web/Dockerfile -t arjunactyl-dashboard:local .
```
