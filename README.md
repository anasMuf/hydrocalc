# HydroCalc — Kalkulator & Simulasi 3D Pengisian Air

**HydroCalc** adalah aplikasi web kalkulator dan simulasi 3D interaktif untuk menghitung estimasi waktu pengisian berbagai wadah air—seperti gelas, ember, drum, bak mandi, dan tandon air—lengkap dengan pengaturan isi awal, kalibrasi debit nyata, animasi pengisian 3D *real-time*, serta *countdown timer* dengan alarm pengingat.

---

## Latar Belakang & Tujuan

Memperkirakan waktu pengisian bak mandi atau tandon air secara manual sering kali tidak akurat karena perbedaan geometri wadah, sisa air yang sudah terisi sebelumnya, serta debit air keran atau pompa yang bervariasi. Kesalahan perkiraan sering berujung pada air meluap serta pemborosan air dan listrik pompa.

**HydroCalc** dirancang untuk menyelesaikan masalah tersebut dengan menyediakan:
1. Perhitungan volume dan waktu pengisian yang presisi berdasarkan rumus geometri masing-masing wadah.
2. Visualisasi 3D interaktif agar pengguna dapat melihat kondisi ketinggian air awal dan simulasi proses pengisian secara nyata.
3. Pengukuran debit air mandiri melalui fitur kalibrasi ember dan *stopwatch* bawaan.
4. Penghitung waktu mundur (*countdown timer*) lengkap dengan notifikasi suara saat wadah terisi penuh.

---

## Fitur Utama

### 1. Penampil Wadah 3D Interaktif (Three.js)
- **5 Model Wadah Prosedural Multi-Bagian:**
  - **Gelas (`cup`):** Dinding kaca miring (*frustum*) transparan, bibir gelas, alas kaca tebal, dan label kurva `HydroCalc`.
  - **Tandon Air (`tank`):** Tangki silinder berusuk semi-transparan dengan tutup ulir, pipa outlet kuningan, indikator level samping, serta pipa inlet PVC internal.
  - **Bak Mandi (`bathtub`):** Bak balok dengan dinding keramik, dinding depan kaca potong (*cutaway*) untuk memantau level air, saluran pembuangan, serta keran *chrome* lengkap dengan aerator dan dua tuas keran.
  - **Drum (`drum`):** Drum silinder berusuk dengan ring penguat atas-bawah, tutup *bung*, dan selang pengisian melengkung di bibir drum.
  - **Ember (`bucket`):** Ember kerucut melebar (*flared*) dengan ring bibir, gagang kawat logam lengkung, dan keran pengisian di atas sisi belakang ember.
- **Kontrol Kamera 360°:** Putar sudut pandang dengan menyeret (*drag*), perbesar/perkecil dengan *scroll*, dan kembalikan posisi kamera lewat tombol **Reset Sudut**.
- **Animasi Aliran & Riak Air:** Saat *countdown* berjalan, aliran air, tetesan jatuh, dan dua riak permukaan memancar tepat dari posisi mulut keran/pipa inlet tiap wadah.
- **Proporsi Dinamis & Fallback Aman:** Ukuran model 3D beradaptasi terhadap rasio dimensi input, dilengkapi deteksi *Software WebGL* untuk menjaga performa dan *fallback* pratinjau 2D bila WebGL tidak tersedia.

### 2. Kalkulator Dimensi & Preset Cepat
- **Satuan Dimensi Fleksibel:** Mendukung input dalam `cm` maupun `m` dengan konversi otomatis tanpa kehilangan presisi.
- **6 Preset Ukuran Umum:** Gelas 480 ml, Ember 20 L, Drum 200 L, Bak Mandi (330 L), Tandon 500 L, dan Tandon 1000 L.

### 3. Pengaturan Isi Awal (%)
- Atur persentase air yang sudah ada di wadah (`0%` – `99%`) melalui *slider*, input angka, atau tombol cepat (`0% Kosong`, `25%`, `50% Setengah`, `75%`, `90% Hampir Penuh`).
- Ketinggian air 3D (termasuk pemetaan tinggi non-linear untuk wadah mengerucut seperti gelas dan ember), sisa ruang liter, dan estimasi waktu langsung diperbarui.

### 4. Input & Kalibrasi Debit Air
- **Input Langsung:** Mendukung satuan `L/menit`, `L/detik`, dan `m³/jam`, serta preset cepat (*Dispenser* `1.5 L/mnt`, *Keran Kecil* `6 L/mnt`, *Keran Standar* `12 L/mnt`, *Selang Pompa* `25 L/mnt`, *Jet Pump* `45 L/mnt`).
- **Kalibrasi Ember + Stopwatch:** Ukur debit keran nyata di rumah dengan mengisi wadah ukur (misalnya ember 10 L atau botol 1 L) menggunakan *stopwatch* bawaan, lalu terapkan hasil debit `L/menit` secara otomatis.

### 5. Countdown Timer, Kecepatan Simulasi & Penyimpanan Lokal
- **Countdown Real-Time:** Menampilkan durasi tersisa (`HH:MM:SS`), perkiraan jam selesai sesuai waktu lokal perangkat, dan bilah progres pengisian.
- **Mode Kecepatan Simulasi:** Pilih `1x Nyata` untuk pengisian akurat waktu sebenarnya, atau `10x` / `60x` untuk pratinjau cepat pengisian wadah berkapasitas besar.
- **Audio Sintetis (Web Audio API):** Efek suara klik lembut dan *chime* alarm otomatis saat wadah penuh tanpa ketergantungan file audio eksternal (dapat dimatikan via tombol **Alarm On/Off**).
- **Konfigurasi Tersimpan (`localStorage`):** Simpan, muat ulang, dan hapus daftar wadah favorit langsung di browser.

---

## Rumus Perhitungan

Seluruh dimensi dinormalisasi ke sentimeter ($\text{cm}$), lalu dikonversi ke liter ($1\ \text{L} = 1000\ \text{cm}^3$):

| Bentuk Wadah | Rumus Volume ($\text{cm}^3$) |
| :--- | :--- |
| **Bak Mandi (Balok)** | $V = P \times L \times T$ |
| **Tandon Air & Drum (Silinder)** | $V = \pi \times r^2 \times t$ |
| **Gelas & Ember (Kerucut Terpancung)** | $V = \frac{\pi \cdot h}{3} \left(R_1^2 + R_1 R_2 + R_2^2\right)$ |

- **Sisa Volume yang Harus Diisi:**
  $$V_{\text{sisa}} = V_{\text{total}} \times \left(1 - \frac{\text{Isi Awal (\%)}}{100}\right)$$
- **Estimasi Waktu Pengisian (detik):**
  $$t_{\text{detik}} = \frac{V_{\text{sisa}}}{Q_{\text{L/menit}}} \times 60$$
- **Kalibrasi Debit dari Wadah Ukur:**
  $$Q_{\text{L/menit}} = \frac{V_{\text{ukur (L)}}}{t_{\text{ukur (detik)}}} \times 60$$

---

## Tech Stack

Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS v4, Three.js (WebGL), Motion, Lucide React, Web Audio API, LocalStorage, Docker, Google Cloud Build, Google Cloud Run

---

## Struktur Direktori

```text
.
├── app/
│   ├── globals.css               # Konfigurasi Tailwind CSS v4 & styling slider
│   ├── layout.tsx                # Root layout, Google Fonts & metadata SEO
│   └── page.tsx                  # Halaman utama (Server Component)
├── components/
│   ├── ContainerViewport3D.tsx   # Scene 3D Three.js, pencahayaan, model & animasi air
│   └── HydroCalcApp.tsx          # Antarmuka kalkulator, kalibrasi, timer & preset tersimpan
├── lib/
│   ├── hydrocalc.ts              # Rumus volume, konversi debit, formatter & Web Audio SFX
│   └── utils.ts                  # Utilitas className
├── hooks/
│   └── use-mobile.ts             # Deteksi viewport mobile
├── Dockerfile                    # Multi-stage build Next.js standalone untuk Cloud Run
├── .dockerignore                 # Pengecualian konteks build Docker
├── next.config.ts                # Konfigurasi Next.js (output: 'standalone')
└── package.json                  # Daftar dependensi & skrip npm
```

---

## Menjalankan Secara Lokal

### Prasyarat
- Node.js versi **20+**
- npm (atau bun)

### Instalasi & Pengembangan

```bash
# 1. Pasang dependensi
npm install

# 2. Jalankan server pengembangan
npm run dev
```

Buka [http://localhost:3000](http://localhost:3000) di browser Anda.

### Perintah Lainnya

```bash
# Memeriksa linting ESLint
npm run lint

# Membuat build produksi
npm run build

# Menjalankan build produksi lokal
npm run start
```

---

## Environment Variables

Aplikasi ini berjalan **100% di sisi klien/browser** untuk seluruh kalkulasi, rendering 3D, audio, dan penyimpanan lokal. **Tidak ada API key, database, maupun secret environment variable** yang wajib dikonfigurasi untuk menjalankan atau men-deploy HydroCalc.

*(File `.env.example` bawaan template tetap tersedia apabila di kemudian hari Anda ingin menambahkan integrasi eksternal.)*

---

## Deployment ke Google Cloud Run

Proyek ini sudah dikonfigurasi dengan `output: 'standalone'` di `next.config.ts` serta `Dockerfile` multi-stage berbasis `node:20-alpine` yang mendengarkan pada port `8080` (`HOSTNAME="0.0.0.0"`).

### Opsi 1: Deploy Langsung via CLI (`gcloud`)

Pastikan **Cloud Run API** dan **Cloud Build API** aktif pada project Google Cloud Anda, lalu jalankan:

```bash
gcloud run deploy hydrocalc \
  --source . \
  --project <GCP_PROJECT_ID> \
  --region asia-southeast2 \
  --allow-unauthenticated
```

### Opsi 2: Continuous Deployment dari GitHub (Cloud Build)
1. Hubungkan repositori GitHub ke layanan Cloud Run / Cloud Build Trigger.
2. Pilih opsi build menggunakan **`Dockerfile`** di direktori root (`/Dockerfile`).
3. Setiap kali ada *push* ke branch utama, Cloud Build akan otomatis membangun image produksi Next.js *standalone* dan men-deploy revisi terbaru ke Cloud Run.
