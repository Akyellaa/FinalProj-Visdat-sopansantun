# Dashboard Kunjungan Wisatawan Mancanegara ke Indonesia 2020–2026

Dashboard web interaktif untuk tugas besar mata kuliah **Visualisasi Data**.
Dashboard ini memperlihatkan perkembangan kunjungan wisatawan mancanegara (wisman)
ke Indonesia dari masa pandemi (2020) hingga 2026: tren bulanan, negara asal
terbesar, proporsi per kawasan, dan perbandingan kuartal antar tahun.

**Kelompok Sopan Santun**

**Link deploy:** _(belum tersedia)_

## Fitur

- **Filter** tahun (2020–2026) dan kawasan (Semua, ASEAN, Asia non-ASEAN, Timur Tengah,
  Eropa, Amerika, Oseania, Afrika). Seluruh KPI dan chart ikut ter-update.
- **Kartu KPI**: total kunjungan, negara penyumbang terbesar, bulan paling ramai, dan
  rata-rata kunjungan per bulan, lengkap dengan perubahan dibanding tahun sebelumnya
  pada periode bulan yang sama.
- **Tren bulanan** (line chart) dengan opsi membandingkan hingga 2 tahun lain.
- **Top 10 negara asal** (horizontal bar chart).
- **Proporsi per kawasan** (doughnut chart). Jika satu kawasan dipilih, chart
  menampilkan proporsi negara di kawasan tersebut (6 teratas + Lainnya).
- **Perbandingan kuartal Q1–Q4 antar tahun** (grouped bar chart), mengikuti filter kawasan.

## Sumber data

Badan Pusat Statistik (BPS), *Jumlah Kunjungan Wisatawan Mancanegara per Bulan Menurut
Kebangsaan*, 2020–2026. Data disimpan di `data/wisman_2020_2026.csv` dalam format long
(satu baris = satu negara pada satu bulan) dengan kolom:

| Kolom | Keterangan |
| --- | --- |
| `tahun` | Tahun (2020–2026) |
| `bulan` | Nomor bulan (1–12) |
| `nama_bulan` | Nama bulan (Januari–Desember) |
| `periode` | Periode dalam format `YYYY-MM` |
| `negara` | Nama negara dalam Bahasa Indonesia |
| `negara_bps` | Nama negara sesuai tabel BPS |
| `kawasan` | ASEAN, Asia (non-ASEAN), Timur Tengah, Eropa, Amerika, Oseania, Afrika |
| `jumlah_kunjungan` | Jumlah kunjungan |

Catatan:

- Data 2026 baru tersedia sampai **Oktober**. Rata-rata 2026 dibagi 10 bulan, perbandingan
  2026 memakai periode Januari–Oktober tahun sebelumnya, dan Q4 2026 tidak ditampilkan.
- Data BPS juga memuat baris **Indonesia** (pemegang paspor Indonesia yang tinggal di luar
  negeri). Baris ini dikeluarkan dari perhitungan lewat konstanta
  `EXCLUDE_INDONESIA = true` di bagian atas `js/main.js`. Ubah menjadi `false` untuk
  mengikutkannya (total 2025 menjadi 15.386.646, sesuai angka resmi BPS; dengan
  pengecualian: 14.754.630).
- Baris residual "Lain-lain" tetap dihitung dalam total, tetapi tidak dimasukkan ke
  peringkat negara.

## Teknologi

Web statis murni tanpa framework dan tanpa build step:

- HTML, CSS, dan JavaScript biasa
- [Chart.js](https://www.chartjs.org/) v4.4.1 (CDN jsDelivr)
- [PapaParse](https://www.papaparse.com/) v5.4.1 (CDN jsDelivr)

## Struktur folder

```
.
├── index.html               # Halaman utama dashboard
├── css/
│   └── style.css            # Gaya visual
├── js/
│   └── main.js              # Pemuatan data, perhitungan, dan chart
├── data/
│   └── wisman_2020_2026.csv # Dataset BPS 2020–2026
└── README.md
```

## Menjalankan secara lokal

CSV dimuat lewat HTTP, jadi halaman **tidak bisa dibuka langsung** dengan klik dua kali
(`file://`). Gunakan salah satu cara berikut:

**Live Server (VS Code)**
1. Pasang ekstensi *Live Server*.
2. Klik kanan `index.html`, pilih **Open with Live Server**.

**Python**
```bash
python -m http.server
```
Lalu buka <http://localhost:8000> di browser.

Koneksi internet diperlukan untuk memuat Chart.js, PapaParse, dan font dari CDN.

## Deploy

Proyek ini bisa langsung di-deploy ke Vercel sebagai static site (tanpa build command,
output directory = root repo).
