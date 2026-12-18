# Peta Lokasi Pengamatan Gambut Sabangau (H243600333)

**Nama:** Siti Ainun Zariah  
**NIM:** H243600333  
**Mata Kuliah:** Sistem Informasi Kehutanan — UAS  
**Konsep Tampilan (Digit Terakhir NIM = 3):** Peta Lokasi Pengamatan (*Manajer Wilayah*)

## Konsep & Fitur Utama
- **Peta Lokasi Pengamatan (Leaflet):** Menampilkan penanda lokasi referensi Taman Nasional Sebangau (`-2.3167, 113.9000`) lengkap dengan *popup* status risiko terkini, nilai muka air tanah, kelembapan tanah, curah hujan, suhu, dan rekomendasi tindakan.
- **W1 — Data & Grafik:** Memuat dataset `sabangau_sample.csv` (192 pengamatan harian) ke dalam tabel data dan grafik deret waktu dengan penanda titik data hilang.
- **W2 — Imputasi:** Menyediakan metode **Interpolasi Linier** (wajib) dan **Rata-rata Bergerak (Moving Average, window 5)** lalu membandingkannya di grafik.
- **W3 — Evaluasi Imputasi:** Menyembunyikan secara acak ~10% titik valid, melakukan imputasi ulang, dan menghitung **RMSE** serta **MAPE**.
- **W4 — Proyeksi Sederhana:** Proyeksi muka air tanah (*h*=4 langkah ke depan) menggunakan **Regresi Linier dari 14 titik terakhir**.
- **W5 — Klasifikasi Risiko:** Empat kelas risiko berbasis ambang muka air tanah **-0,4 m** (PP No. 57 Tahun 2016) beserta rekomendasi tindakan.
- **W6 — Metodologi & Keterbatasan:** Menjelaskan sumber data, metode, asumsi, dan pernyataan bahwa aplikasi bukan alat peringatan dini resmi.

## Cara Menjalankan di Komputer
1. Unduh atau *clone* repositori ini.
2. Pastikan `sabangau_sample.csv` berada di folder yang sama dengan `index.html`.
3. Buka folder di **VS Code**, jalankan ekstensi **Live Server** (klik kanan `index.html` → *Open with Live Server*).

## Ringkasan Satu Halaman
- **Metode Imputasi Terbaik:** Berdasarkan pengujian acak ~10% titik valid, metode terbaik ditentukan otomatis dari nilai RMSE terendah pada tabel evaluasi di aplikasi.
- **Aturan Klasifikasi Risiko:** Rendah (`WT > -0,2 m`), Sedang (`-0,4 m < WT ≤ -0,2 m`), Tinggi (`-0,6 m < WT ≤ -0,4 m`), dan Ekstrem (`WT ≤ -0,6 m`).
- **Keterbatasan:** Aplikasi statis berbasis purwarupa akademik, tidak terhubung ke sensor *real-time*, dan bukan alat peringatan dini resmi.

## Daftar Sumber & Pustaka
- Mahdiyasa et al. (2025), *Ecological Informatics*, doi:10.1016/j.ecoinf.2025.103532
- Taufik et al. (2022), *Agricultural and Forest Meteorology*
- PP No. 57 Tahun 2016 tentang Perlindungan dan Pengelolaan Ekosistem Gambut
- Syam'ani (2025), *Pemrosesan Citra Penginderaan Jauh Berbasis Python dan Google Earth Engine, Vol. 1* (ULM Press)
- Pustaka Web: **Leaflet 1.9.4**, **Chart.js 4.4.3**, **PapaParse 5.4.1**