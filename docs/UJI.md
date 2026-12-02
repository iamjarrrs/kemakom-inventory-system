# Protokol Pengujian & Evaluasi

> Versi 1 · 26 November 2026
> Dokumen ini mengikat: metrik, cara pengambilan data, dan instrumen. Jangan mengubah rumus setelah data diambil.

---

## 1. Klaim, Metrik, dan Sumber Data

| Klaim | Metrik | Instrumen | Waktu |
|---|---|---|---|
| Data akurat | Akurasi item & unit | Hitung Fisik vs sistem | 26–28 Nov, 2 Des, 6 Des |
| Ketertelusuran | 100% mutasi punya referensi & pelaku | Audit ledger + test | 6 Des |
| Akuntabilitas self-service | Rasio transaksi terverifikasi & median jeda verifikasi | Data peminjaman | 6 Des |
| Hitung fisik efisien | Waktu hitung fisik | Stopwatch per batch | 2 Des |
| Katalog mempermudah | Waktu & keberhasilan tugas | 3 tugas, 5 responden | 3–4 Des |
| Pengguna menerima | Skor EUCS | Kuesioner 12 item | 3–4 Des |
| Sistem berfungsi | 24 skenario | Black box | 2 Des |

---

## 2. Rumus Akurasi

Gunakan dua rumus, laporkan keduanya:

```
Akurasi item (%) = (jumlah item dengan selisih = 0 / jumlah item dihitung) × 100
Akurasi unit (%) = (1 − Σ|selisih| / Σ qty_sistem) × 100
```

- `selisih = qty_fisik − qty_sistem`.
- Untuk **baseline**, `qty_sistem` = angka spreadsheet, `qty_fisik` = hasil hitung.
- Untuk **hitung fisik**, `qty_sistem` = `qty_sistem_snapshot`, `qty_fisik` = hitungan lapangan.
- Laporkan juga: total item, total unit, jumlah selisih positif, jumlah selisih negatif, dan daftar item yang beda.
- Bila `Σ qty_sistem = 0`, laporkan akurasi item saja dan sebutkan kasusnya.

Contoh: 60 item, 6 item beda, total unit sistem 240, Σ|selisih| = 9.

```
Akurasi item = (54/60) × 100 = 90,0%
Akurasi unit = (1 − 9/240) × 100 = 96,25%
```

---

## 3. Baseline (Sebelum Sistem)

**Tujuan:** mendapatkan angka pembanding yang tidak bisa diubah setelahnya.

Langkah:

1. Export 3 sheet ke CSV **apa adanya**. Jangan edit.
2. Simpan file asli + catat `sha256` untuk bukti.
3. Tentukan sampel:
   - Jika jenis barang ≤ 80 → hitung **semua**.
   - Jika > 80 → stratified per kategori, minimal 60% per kategori; laporkan jumlah dan metode.
4. Hitung fisik per item: `qty_fisik` (layak pakai) dan `qty_rusak`.
5. Catat waktu mulai dan selesai per kategori (stopwatch).
6. Foto kondisi rak/kategori (tanpa wajah orang, opsional).
7. Isi tabel pencatatan (lihat §8).

**Jangan** membersihkan atau mengoreksi spreadsheet sebelum baseline. Anomali justru bagian dari temuan.

---

## 4. Hitung Fisik dengan Sistem

Dua titik:

| Titik | Tanggal | Tujuan |
|---|---|---|
| Hitung Fisik awal | 2 Des | Mengukur selisih setelah input saldo awal (data spreadsheet) dan waktu hitung fisik |
| Hitung Fisik akhir | 6 Des | Mengukur apakah ledger menjaga akurasi setelah 5–6 hari pemakaian |

Protokol:

1. Buat sesi per kategori (atau semua) sesuai sampel baseline.
2. Hitung per batch kecil (5–10 item) kapan saja; sesi boleh berlangsung beberapa hari dan **tidak mengunci transaksi**.
3. Untuk setiap item: isi `qty_fisik` (layak pakai) dan `qty_fisik_rusak`; koreksi langsung diterapkan sistem.
4. Isi alasan untuk setiap selisih; foto bukti opsional bila ada.
5. Catat waktu mulai–selesai **per batch**, lalu jumlahkan. Catat juga jumlah item per batch.
6. Setelah selesai, finalisasi untuk menutup laporan (tidak menerbitkan koreksi baru).
7. Lakukan recount cepat pada 5 item yang sebelumnya beda untuk memastikan koreksi benar.

**Definisi hitung:** hanya unit layak pakai yang masuk `qty_fisik`. Unit rusak masuk `qty_fisik_rusak` dan tidak mengubah selisih. Sosialisasikan sebelum menghitung.

---

## 5. Pengukuran Waktu Pencarian Informasi

**Responden:** 5 orang (minimal 3), bukan admin sekre, pernah meminjam barang.

**Tugas** (dikerjakan di spreadsheet dan di aplikasi):

| Kode | Tugas | Berhasil bila |
|---|---|---|
| T1 | Temukan foto dan deskripsi barang X | Responden menunjukkan foto yang benar |
| T2 | Tentukan apakah barang Y tersedia pada tanggal D1–D2 | Jawaban benar (tersedia/tidak + alasan) |
| T3 | Temukan tanggal barang Z dikembalikan | Tanggal benar |

Protokol:

1. Latihan singkat 1 tugas, tidak dihitung.
2. Urutan sistem diacak per responden (spreadsheet dulu / aplikasi dulu) untuk mengurangi efek belajar.
3. Batas waktu 120 detik per tugas; lewat batas dianggap gagal.
4. Catat waktu (detik) dan status berhasil/gagal.
5. Laporkan median waktu dan success rate per tugas per sistem.

Catatan penting: Jika foto belum dilengkapi, catat keterbatasan ini secara jujur; bandingkan dengan ketersediaan informasi di spreadsheet.

---

## 6. Black Box Testing (24 Skenario)

| # | Skenario | Ekspektasi |
|---|---|---|
| 1 | Login kredensial benar | `200` + token |
| 2 | Login kredensial salah | `401` |
| 3 | PEMINJAM akses endpoint admin | `403` |
| 4 | Akun non-admin mencoba endpoint admin | `401/403` |
| 5 | Katalog publik | Hanya barang `is_active` |
| 6 | Detail barang | Foto tampil jika tersedia |
| 7 | Admin tambah barang + foto opsional | Tersimpan; foto di Cloudinary jika diunggah |
| 8 | Admin soft delete barang | Hilang dari katalog, riwayat tetap |
| 9 | Cek ketersediaan tanpa konflik | `available` sesuai |
| 10 | Cek ketersediaan overlap | `available` berkurang |
| 11 | Barang terlambat | Tetap dianggap tidak tersedia |
| 12 | Barang `HABIS_PAKAI` | `available = on_hand − pending` |
| 13 | Ajukan melebihi stok | `422` + detail kekurangan |
| 14 | Approve | Status `DISETUJUI` |
| 15 | Reject | Status `DITOLAK` + alasan |
| 16 | Serah terima self-service oleh pemilik | Stok turun, `diambil_oleh` = pemilik |
| 17 | Serah terima oleh bukan pemilik | `403` |
| 18 | Kembali sebagian | Outstanding berkurang, status tetap `DIPINJAM` |
| 19 | Kembali dengan rusak/hilang | Detail tercatat, **tidak ada** mutasi `RUSAK`/`HILANG` |
| 20 | Kembali lunas | Status `SELESAI`, stok naik sesuai yang baik |
| 21 | Verifikasi admin | `diverifikasi_at` terisi, `qty_menunggu_verifikasi` menjadi 0, tidak ada mutasi stok baru |
| 22 | Hitung fisik: hitungan pertama | Snapshot tersimpan, koreksi sesuai selisih |
| 23 | Hitung fisik: edit hitungan | Koreksi delta tepat, total = selisih akhir |
| 24 | Mutasi stok diubah/dihapus | Tidak ada route/service (ditolak) |

Kolom tabel hasil: `No | Skenario | Hasil diharapkan | Hasil aktual | Status (Lulus/Gagal) | Catatan`.

---

## 7. EUCS (End-User Computing Satisfaction)

### 7.1 Responden & consent

- 20–30 responden: pengurus BEM dan panitia yang pernah mencoba sistem.
- Minimal telah mencoba 3 tugas pada sesi demo.
- Cantumkan consent: tujuan penelitian, sukarela, data dianonimkan, boleh berhenti kapan saja.

### 7.2 Profil responden

- Peran (pengurus/panitia/peminjam).
- Frekuensi meminjam barang (1×, 2–3×, >3×).
- Pernah/tidak memakai spreadsheet sebelumnya.

### 7.3 Instrumen (Likert 1–5)

1 = sangat tidak setuju, 5 = sangat setuju.

**Content**

1. Sistem menyediakan informasi barang yang saya butuhkan (jumlah, kondisi, keterangan).
2. Informasi ketersediaan pada tanggal tertentu cukup lengkap untuk merencanakan peminjaman.
3. Keterangan barang (deskripsi, kategori, catatan lokasi) membantu saya mengenali barang.

**Accuracy**

4. Jumlah stok yang ditampilkan sistem sesuai dengan kondisi fisik di sekre.
5. Riwayat peminjaman dan mutasi stok tercatat tanpa kehilangan jejak.
6. Status peminjaman (menunggu/disetujui/dipinjam/selesai) yang ditampilkan akurat.

**Format**

7. Tampilan katalog dan grid hitung fisik jelas serta mudah dibaca.
8. Informasi penting (stok, tanggal kembali, status) tersusun di tempat yang mudah ditemukan.

**Ease of Use**

9. Sistem mudah dipelajari tanpa pelatihan panjang.
10. Saya dapat menyelesaikan peminjaman tanpa harus datang ke sekre.

**Timeliness**

11. Informasi ketersediaan dan tanggal pengembalian dapat saya peroleh dengan cepat.
12. Perubahan stok setelah transaksi atau hitung fisik langsung terlihat pada sistem.

**Pertanyaan terbuka:** "Apa satu hal yang paling perlu diperbaiki dari sistem ini?"

### 7.4 Analisis

- Rata-rata per item, per dimensi, dan keseluruhan.
- Interval kategori: `(5 − 1) / 5 = 0,8`.

| Rentang | Kategori |
|---|---|
| 1,00–1,80 | Sangat tidak setuju |
| 1,81–2,60 | Tidak setuju |
| 2,61–3,40 | Netral |
| 3,41–4,20 | Setuju |
| 4,21–5,00 | Sangat setuju |

- **Cronbach's alpha** keseluruhan:

```
α = (k / (k − 1)) × (1 − Σσ²item / σ²total)
```

`k` = jumlah item (12). Laporkan nilai α; α ≥ 0,70 dianggap cukup. Karena tiap dimensi hanya 2–3 item, jangan menjadikan alpha per dimensi sebagai dasar utama; gunakan alpha keseluruhan + rata-rata item.
- Laporkan `n` aktual. Jika < 20, tulis sebagai keterbatasan, jangan mengarang.

---

## 8. Template Pencatatan Data

### 8.1 Baseline / hitung fisik

```csv
kode_barang,nama,kategori,qty_sistem,qty_fisik,qty_rusak,selisih,alasan,waktu_mulai,waktu_selesai,petugas
```

### 8.2 Waktu pencarian

```csv
responden,kode_tugas,sistem,urutan,detik,berhasil,catatan
```

### 8.3 EUCS

```csv
responden,peran,frekuensi,q1,q2,...,q12,terbuka
```

Simpan mentah di satu folder; olah di spreadsheet terpisah agar bisa diaudit.

---

## 9. Etika

- Izin tertulis ketua BEM sebelum pengambilan data.
- Consent di awal kuesioner.
- Tidak mencantumkan nama, NIM, kontak, atau foto orang di artikel.
- Data mentah disimpan lokal, tidak dibagikan publik.
- Screenshot bebas logo/nama kampus.

---

## 10. Keterbatasan yang Wajib Ditulis di Artikel

1. Uji coba terbatas 5–6 hari, bukan pilot jangka panjang.
2. Studi kasus tunggal; hasil tidak dapat digeneralisasi.
3. `n` EUCS kecil (20–30) dan bersifat self-report.
4. Tanpa kelompok kontrol; perbandingan waktu memakai desain within-subject.
5. Hitung fisik mengukur unit layak pakai, bukan total fisik termasuk barang rusak.
6. Belum mengukur dampak finansial atau pengurangan frekuensi kunjungan secara longitudinal.
7. Tanpa pengawasan fisik di sekre; kebenaran bergantung pada bukti foto, timestamp, pelaku, dan verifikasi sampel.
8. Jeda verifikasi admin bisa panjang; laporkan rasio transaksi terverifikasi dan median jedanya.
