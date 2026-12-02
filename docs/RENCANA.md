# Rencana Proyek & Artikel Ilmiah — Sistem Inventaris BEM

> Versi 3 · 26 November 2026
> Perubahan v3: serah terima/pengembalian self-service, verifikasi asinkron, dan hitung fisik inkremental tanpa lock.
> Dokumen ini adalah acuan tunggal untuk scope, jadwal, dan evaluasi. Detail teknis ada di dokumen terkait.

---

## 0. Ringkasan

| Item | Isi |
|---|---|
| Periode | 26 November – 9 Desember 2026 (13 hari menuju deadline) |
| Eksekusi | Solo, 6–8 jam/hari |
| Deliverable | Aplikasi web live + artikel ilmiah **submitted** ke jurnal (bukti OJS) |
| Studi kasus | Sistem inventaris barang Badan Eksekutif Mahasiswa (BEM); nama organisasi & kampus disamarkan, data pribadi dianonimkan |
| Klaim ilmiah | **Rekonsiliasi data**: akurasi stok dan ketertelusuran mutasi, bukan sekadar CRUD |
| Metode pengembangan | **RAD (Rapid Application Development) / Prototyping** |

**Dokumen terkait:**

- [`ERD.md`](./ERD.md) — model data, ledger, rumus ketersediaan, aturan hitung fisik.
- [`API.md`](./API.md) — endpoint, RBAC, kontrak request/response.
- [`UJI.md`](./UJI.md) — protokol pengujian, black box, instrumen EUCS.

---

## 1. Masalah & Kontribusi

Kondisi saat ini:

1. Peminjaman lewat Google Form + spreadsheet 3 sheet.
2. Tidak ada informasi ketersediaan dan tanggal pengembalian.
3. Data spreadsheet sering tidak sesuai fisik; selisih tidak pernah terdeteksi.
4. Tidak ada foto barang, sehingga panitia harus datang ke sekre untuk melihat pilihan.

Kontribusi yang diklaim:

1. **Buku mutasi stok (append-only ledger)** sebagai sumber tunggal perhitungan stok, sehingga setiap perubahan dapat ditelusuri.
2. **Hitung fisik berkala (closed-loop)** yang mendeteksi selisih dan menerbitkan koreksi secara terkontrol.
3. **Ketersediaan berbasis rentang tanggal** yang memperhitungkan peminjaman aktif, keterlambatan, dan barang habis pakai.
4. **Katalog visual** untuk mengurangi ketergantungan pada kunjungan fisik.
5. **Akuntabilitas digital**: karena tidak ada petugas tetap di sekre, aksi fisik dicatat oleh pelaku dengan timestamp/pelaku dan diverifikasi asinkron; foto bukti opsional pada tahap awal.

---

## 2. Decision Log

| # | Keputusan | Konsekuensi |
|---|---|---|
| 1 | Klaim utama = rekonsiliasi data | Evaluasi harus mengukur akurasi & ketertelusuran, bukan hanya kepuasan |
| 2 | **QR & stiker dibatalkan** | Hitung fisik memakai grid foto + input angka; tidak ada logistik label |
| 3 | **Lokasi rak dihapus** | Diganti `catatan_lokasi` teks opsional |
| 4 | Stack React + Express + Prisma + MySQL (XAMPP lokal) | Sesuai permintaan dosen, konsisten dev & produksi |
| 5 | **RAD** menggantikan MDLC | Sistem transaksional, bukan multimedia |
| 6 | Pemisahan `ASET_PINJAM` / `HABIS_PAKAI` | Menambah kasus uji, tapi sesuai data sekre (P3K, isi ulang) |
| 7 | **Approval penuh** (tanpa parsial) | Menyederhanakan logika ketersediaan |
| 8 | **Hitung fisik inkremental tanpa lock** | Snapshot per item, koreksi langsung, sesi boleh berhari-hari |
| 9 | **Self-service + verifikasi asinkron** | Peminjam mencatat ambil/kembali; foto opsional pada tahap awal; admin verifikasi belakangan |
| 10 | Nama organisasi disamarkan | Semua screenshot bebas logo/nama kampus |
| 11 | Prioritas jurnal **tanpa/biaya rendah APC** | Pilihan menyempit; wajib verifikasi, jangan asal |
| 12 | EUCS 12 item, deskriptif | Tanpa uji hipotesis; laporkan Cronbach's alpha |

---

## 3. Scope

### Masuk scope

- Autentikasi admin JWT (`ADMIN`) dan self-service peminjam lewat `kode_pinjam` + PIN (tanpa akun).
- CRUD kategori & barang + foto Cloudinary + `catatan_lokasi` + `sifat_barang`.
- Katalog publik + pencarian + filter kategori.
- Cek ketersediaan berbasis rentang tanggal (overlap + overdue + habis pakai).
- Pengajuan, approve/reject, serah terima, pengembalian (baik/rusak/hilang); foto bukti opsional.
- **Self-service**: peminjam mencatat ambil/kembali untuk pinjamannya sendiri; admin memverifikasi.
- Ledger `mutasi_stok` append-only.
- Hitung fisik grid foto inkremental + laporan selisih + koreksi per item.
- Input data awal langsung via UI admin atau `prisma/seed.js` (tanpa import CSV).
- Laporan ringkas + export CSV.

### Keluar scope (dilarang masuk)

- QR code/stiker, lokasi rak terstruktur.
- Denda uang, WhatsApp gateway, approval berlapis, waitlist, paket dekorasi.
- Dashboard analitik berat, export PDF, aplikasi mobile native.
- Tabel notifikasi khusus (cukup counter status `MENUNGGU` di dashboard admin).

**Aturan perubahan scope:** setelah 30 November, menambah fitur wajib disertai pemotongan fitur lain dengan estimasi waktu setara. Tidak ada penambahan tanpa pemotongan.

---

## 4. Arsitektur & Stack

| Lapisan | Teknologi | Catatan |
|---|---|---|
| Frontend | React + Vite + Tailwind/DaisyUI | Deploy Vercel/Netlify |
| Backend | Express + Prisma | Deploy Render/Railway/Koyeb; **bukan** serverless Vercel/Netlify |
| Database | MySQL (XAMPP lokal → MySQL cloud prod) | `npx prisma db push`; uji koneksi MySQL cloud 28 Nov |
| Media | Cloudinary | Upload **signed**, maks. 5 MB, jpg/png/webp |
| Auth | JWT Bearer + bcrypt | Token 7 hari; rate limit login |
| Validasi | zod | Schema per endpoint |

Catatan operasional:

- **CORS** whitelist domain frontend.
- **Env** terpisah: `DATABASE_URL`, `JWT_SECRET`, `CLOUDINARY_*`, `FRONTEND_ORIGIN`.
- **Timezone** aplikasi `Asia/Jakarta`, penyimpanan UTC.
- **Backup**: export CSV ledger + tabel utama setiap selesai hitung fisik.

---

## 5. Metode & Evaluasi

Metode pengembangan **RAD**: requirement → prototype → user feedback → finalisasi. Siklus pendek ini cocok dengan deadline dan sifat sistem yang transaksional.

### 5.1 Metrik

| Klaim | Metrik | Sumber |
|---|---|---|
| Data akurat | Akurasi item & unit (rumus di `UJI.md`) | Baseline vs hitung fisik awal vs hitung fisik akhir |
| Ketertelusuran | 100% mutasi punya `referensi` + `dibuat_oleh`; tidak ada update/delete | Audit ledger + test |
| Akuntabilitas | Rasio transaksi terverifikasi + median jeda | Data peminjaman |
| Hitung fisik efisien | Waktu hitung fisik manual vs aplikasi | Stopwatch per batch, operator sama |
| Katalog mempermudah | Waktu & tingkat keberhasilan menemukan info | 3 tugas, 5 responden |
| Pengguna menerima | Skor EUCS per dimensi + alpha | 20–30 responden |
| Sistem berfungsi | 24 skenario black box | `UJI.md` |

### 5.2 Baseline

- Sampel: hitung **semua** jenis barang bila ≤ 80; bila lebih, stratified per kategori dan laporkan jumlahnya.
- Angka final jumlah item **dikunci 26 Nov** dan dicatat di `UJI.md`.
- Input saldo awal **apa adanya** sesuai angka `JUMLAH TERKINI` spreadsheet sebelum baseline.

### 5.3 Titik pengukuran

1. **Baseline** (26–28 Nov): spreadsheet vs fisik.
2. **Hitung fisik awal** (2 Des): setelah input saldo awal, sebelum pilot.
3. **Hitung fisik akhir** (6 Des): setelah 5–6 hari pemakaian nyata.
4. **EUCS** (3–4 Des): setelah responden mencoba sistem.

### 5.4 Etika

- Izin tertulis dari ketua BEM untuk studi kasus dan publikasi.
- Informed consent di kuesioner: tujuan, sukarela, data dianonimkan.
- Artikel hanya memuat data agregat; nama peminjam, NIM, dan kontak tidak dipublikasikan.
- Screenshot bebas nama orang dan logo organisasi.

---

## 6. Jadwal & Definition of Done

| Tanggal | Fokus | Definition of Done |
|---|---|---|
| **26 Nov** | Perbaikan dokumen, baseline fisik, booking responden, init repo + `schema.prisma` | `ERD.md` v3 & dokumen pendukung final; jumlah sampel baseline dikunci; baseline tercatat; `prisma db push` sukses di MySQL XAMPP |
| **27 Nov** | Auth + RBAC, CRUD kategori/barang, upload Cloudinary, `ledgerService` | Login admin + self-service PIN; foto opsional tersimpan; stok tampil dari agregasi ledger; test ledger lulus |
| **28 Nov** | Katalog React + detail + riwayat ledger + **uji koneksi MySQL staging** | Katalog responsif; `db push` ke MySQL remote sukses; jurnal target + cadangan dipilih |
| **29 Nov** | Ketersediaan (overlap/overdue/habis), ajukan, approve, serah terima self-service | 5 test ketersediaan lulus; overlap ditolak otomatis; peminjam bisa mencatat ambil untuk pinjamannya sendiri |
| **30 Nov** | Pengembalian self-service + verifikasi + laporan + **GATE** | Pengembalian parsial & rusak/hilang tervalidasi; **tanpa** mutasi ganda; dashboard "perlu verifikasi" tampil |
| **1 Des** | Hitung fisik inkremental + koreksi per item + laporan | Snapshot per item; edit hitungan menerbitkan delta; sesi bisa dicicil tanpa lock |
| **2 Des** | Deploy + input saldo awal + hitung fisik awal + black box + **pilot mulai** | Aplikasi live; data awal terisi; laporan selisih baseline tercatat; 24 skenario diuji |
| **3–4 Des** | Demo + EUCS + tulis Pendahuluan | ≥ 20 responden; waktu pencarian tercatat; Bab 1 selesai |
| **5 Des** | Metode + Implementasi + finalisasi format jurnal | Bab Metode & Implementasi selesai; template & sitasi sesuai |
| **6 Des** | Hitung fisik akhir + olah data + Hasil | Akurasi, waktu, black box, EUCS lengkap; Bab Hasil selesai |
| **7 Des** | Pembahasan + Kesimpulan + Abstrak + similarity | Naskah lengkap; similarity di bawah batas jurnal |
| **8 Des** | Submit OJS + simpan bukti | Status *Submitted* + email/ID tersimpan |
| **9 Des** | Buffer | Siap dikumpulkan |

### Gate 30 November

Jika alur inti (`katalog → ajukan → approve → serah terima → kembali → ledger`) belum bisa didemokan:

1. Sederhanakan hitung fisik menjadi tabel input tanpa grid (tetap memakai snapshot & koreksi).
2. Kurangi cakupan foto menjadi 30 item prioritas.
3. **Jangan** menambah fitur baru setelah gate.

---

## 7. Risiko & Mitigasi

| Risiko | Dampak | Mitigasi |
|---|---|---|
| Deploy/MySQL/Cloudinary gagal | Pilot tidak jalan | Uji koneksi MySQL cloud 28 Nov; siapkan fallback Postgres/MySQL cloud lain |
| Bug ledger / stok minus | Data pilot tidak valid | 15 kasus uji wajib di `ERD.md` §5; transaksi DB |
| Penyalahgunaan self-service (foto tidak sesuai) | Stok tidak akurat | Catat pelaku/timestamp, verifikasi admin, foto opsional; laporkan rasio verifikasi |
| Hitung fisik tidak selesai (dicicil) | Coverage rendah | Hitung per batch 5–10 item; laporan menampilkan coverage |
| Scope creep | Tidak selesai | Gate 30 Nov; aturan tambah = potong |
| Responden < 20 | EUCS lemah | Booking 26 Nov; demo satu sesi; laporkan jumlah aktual |
| Baseline tidak lengkap | Klaim akurasi gugur | Hitung semua item ≤ 80; catat selisih saldo awal vs fisik |
| Jurnal lambat/predator | Tidak ada bukti submit | Pilih 2 kandidat 28–30 Nov; verifikasi SINTA/Garuda; cek APC & scope |
| Foto kurang | Katalog kurang meyakinkan | Foto opsional; prioritaskan 30–40 item saat waktu tersedia |

---

## 8. Pemilihan Jurnal

Dilakukan **28–30 November**, bukan 5 Desember.

Checklist per kandidat:

- [ ] Status akreditasi dicek di `sinta.kemdikbud.go.id` (jangan percaya klaim blog).
- [ ] Scope sesuai Sistem Informasi / Informatika.
- [ ] APC jelas (Rp 0 atau terjangkau); jangan korbankan kualitas demi gratis.
- [ ] Template dan gaya sitasi tersedia.
- [ ] Batas similarity diketahui.
- [ ] Estimasi waktu review realistis.
- [ ] Punya 1 jurnal cadangan.

Strategi: pilih 1 target + 1 cadangan. Siapkan naskah agar bisa dipindah template dalam < 2 jam. Simpan bukti submit (screenshot status OJS + email).

---

## 9. Kerangka Artikel (IMRaD)

1. **Judul** — menekankan rekonsiliasi data berbasis ledger dan hitung fisik pada studi kasus BEM.
2. **Abstrak** — masalah selisih & pencarian info → arsitektur ledger + hitung fisik + ketersediaan tanggal → evaluasi → ringkasan hasil.
3. **Pendahuluan** — kondisi riil, keterbatasan CRUD konvensional, gap penelitian, kontribusi.
4. **Metode** — RAD, desain ledger, closed-loop hitung fisik, pemisahan sifat barang, protokol evaluasi.
5. **Hasil & Pembahasan** — implementasi, black box, akurasi baseline vs hitung fisik, waktu, EUCS, keterbatasan.
6. **Kesimpulan** — pencapaian klaim dan saran pengembangan.

**Referensi:** 15–20 sumber, dominan 2020–2026, ditambah rujukan metode (RAD) dan instrumen EUCS (Doll & Torkzadeh, 1988). Gunakan Mendeley/Zotero sejak awal.

---

## 10. Larangan

1. Tidak memfabrikasi data responden, hasil uji, atau statistik.
2. Tidak menambah fitur di luar scope tanpa memotong fitur lain.
3. Tidak mempublikasikan data pribadi (nama, NIM, kontak, foto orang).
4. Tidak memakai QR/stiker, lokasi rak, atau denda uang.
5. Tidak mengklaim "publish" sebelum ada bukti status dari jurnal.

---

## 11. Tiga Hal yang Tidak Bisa Diwakilkan

1. **Konfirmasi dosen** hari ini: "publish" berarti submitted atau terbit?
2. **Baseline hitung fisik** hari ini/ besok: tanpa ini tidak ada pembanding.
3. **Booking sesi responden** untuk 3–4 Desember: koordinasi orang butuh waktu.
