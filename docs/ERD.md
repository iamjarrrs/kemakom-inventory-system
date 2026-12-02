# ERD & Kontrak Data — Sistem Inventaris BEM

> Versi 3 · 26 November 2026
> Menggantikan versi 2. Perubahan utama: serah terima/pengembalian self-service, hitung fisik inkremental tanpa lock global, dan kolom verifikasi.

---

## 0. Ringkasan Perubahan v3

1. **Self-service**: peminjam dapat mencatat serah terima dan pengembalian sendiri (foto opsional saat tahap awal); admin memverifikasi kondisi barang kembali secara asinkron.
2. **Hitung fisik inkremental**: `qty_sistem_snapshot` diambil **per item saat pertama dihitung**, bukan saat sesi dibuat.
3. **Koreksi diterapkan per item** saat dihitung; edit hitungan menerbitkan koreksi selisih (delta).
4. **Lock global dihapus**; tidak ada lagi `409 OPNAME_AKTIF`.
5. `peminjaman` mendapat `diambil_oleh`, `dikembalikan_oleh`, `diverifikasi_oleh`, `diverifikasi_at`, `catatan_verifikasi`.
6. `opname_sesi.snapshot_at` dihapus; waktu snapshot per item ada di `opname_detail.dicatat_at`.
7. Finalisasi hitung fisik hanya menutup laporan, tidak menerbitkan koreksi.

---

## 1. Prinsip Desain Data

1. **Konsistensi MySQL (XAMPP lokal & cloud produksi).** Semua field status/jenis memakai `String` agar fleksibel terhadap perubahan tanpa migrasi enum yang rumit. Sinkronisasi memakai `npx prisma db push`.
2. **Ledger append-only.** `barang` tidak punya kolom stok. Stok selalu dihitung dari `SUM(mutasi_stok.qty_delta)`. Tidak ada `UPDATE` atau `DELETE` pada `mutasi_stok`.
3. **Ledger mencatat unit layak pakai.**
   - `on_hand` = unit layak pakai yang ada di sekre.
   - `outstanding` = unit layak pakai yang sedang dipinjam dan belum kembali.
   - Unit rusak/hilang **akibat peminjaman** dicatat di `peminjaman_detail` dan **tidak** diterbitkan sebagai mutasi `RUSAK`/`HILANG`, karena unit tersebut sudah dikeluarkan saat serah terima. Menerbitkan mutasi lagi akan mengurangi stok dua kali.
   - Mutasi `RUSAK`/`HILANG` hanya untuk kejadian **di luar peminjaman** (rusak/hilang saat disimpan, atau temuan hitung fisik di luar sesi).
4. **Sifat barang.**
   - `ASET_PINJAM`: dipinjam dan wajib kembali; ketersediaan berbasis rentang tanggal.
   - `HABIS_PAKAI`: keluar permanen saat serah terima; tidak ada pengembalian; bertambah lewat restock.
5. **Soft delete.** Menghapus barang berarti `is_active = false`; riwayat tetap utuh.
6. **Timezone.** Simpan `DateTime` dalam UTC. Logika tanggal bisnis memakai `Asia/Jakarta` lewat helper `startOfDayWIB()` dan `endOfDayWIB()`.
7. **Transaksi database.** Semua operasi yang mengubah stok dibungkus satu transaksi (`prisma.$transaction`).
8. **Append-only ditegakkan di service layer** (tidak ada route update/delete mutasi) dan perlu diverifikasi lewat test.
9. **Self-service dengan verifikasi asinkron.** Aksi fisik (ambil/kembali) dicatat oleh pelaku—peminjam atau admin—beserta timestamp (foto opsional). Barang kembali baik menambah stok fisik, tetapi masuk status **menunggu verifikasi** dan belum boleh dipinjam sampai admin memverifikasi.

---

## 2. Diagram Relasi

```mermaid
erDiagram
    users ||--o{ peminjaman : "mengajukan / memproses"
    users ||--o{ mutasi_stok : "mencatat"
    users ||--o{ opname_sesi : "membuat"
    users ||--o{ opname_detail : "menghitung"
    kategori ||--o{ barang : "mengelompokkan"
    kategori ||--o{ opname_sesi : "lingkup opname"
    barang ||--o{ peminjaman_detail : "dipinjam dalam"
    barang ||--o{ mutasi_stok : "dicatat pada"
    barang ||--o{ opname_detail : "diperiksa pada"
    peminjaman ||--o{ peminjaman_detail : "berisi"
    opname_sesi ||--o{ opname_detail : "mencakup"
```

---

## 3. Spesifikasi Tabel

### `users`

| Kolom | Tipe | Aturan |
|---|---|---|
| `id` | Int | PK, auto increment |
| `nama` | String | wajib |
| `email` | String | unik, wajib |
| `password_hash` | String | bcrypt |
| `role` | String | `PEMINJAM` \| `ADMIN` \| `SISTEM` |
| `kontak` | String? | opsional |
| `is_active` | Boolean | default `true` |
| `created_at` | DateTime | default now |
| `updated_at` | DateTime | auto update |

### `kategori`

| Kolom | Tipe | Aturan |
|---|---|---|
| `id` | Int | PK |
| `nama` | String | unik, wajib |
| `kode_prefix` | String? | opsional (mis. `PE`, `PM`, `PA`, `P3K`) |
| `deskripsi` | String? | opsional |
| `created_at` | DateTime | default now |

### `barang`

| Kolom | Tipe | Aturan |
|---|---|---|
| `id` | Int | PK |
| `kategori_id` | Int | FK → `kategori.id` |
| `kode_barang` | String | unik, wajib (mis. `PE-P-001-PRNT`, `P3K-001`) |
| `nama` | String | wajib |
| `deskripsi` | String? | opsional (untuk P3K: gabungkan jenis, indikasi, dan kadaluarsa) |
| `catatan_lokasi` | String? | teks bebas, pengganti rak |
| `satuan` | String | default `'unit'` (mis. `pcs`, `rim`, `pack`, `strip`) |
| `sifat_barang` | String | `ASET_PINJAM` (default) \| `HABIS_PAKAI` |
| `foto_url` | String? | URL Cloudinary (1 foto utama per barang) |
| `foto_public_id` | String? | untuk hapus/ganti aset di Cloudinary |
| `is_active` | Boolean | default `true` |
| `created_at` | DateTime | default now |
| `updated_at` | DateTime | auto update |

Index: `(kategori_id, is_active)`, `(nama)`.

### `peminjaman`

| Kolom | Tipe | Aturan |
|---|---|---|
| `id` | Int | PK |
| `kode_pinjam` | String | unik, mis. `PJM-20261202-001` |
| `peminjam_id` | Int | FK → `users.id` |
| `kegiatan` | String | wajib |
| `tgl_pinjam_rencana` | DateTime | tanggal mulai (WIB) |
| `tgl_kembali_rencana` | DateTime | tanggal selesai (WIB) |
| `tgl_serah_terima` | DateTime? | diisi saat handover |
| `tgl_kembali_aktual` | DateTime? | diisi saat semua detail ASET selesai |
| `status` | String | `MENUNGGU` \| `DISETUJUI` \| `DITOLAK` \| `DIPINJAM` \| `SELESAI` \| `DIBATALKAN` |
| `catatan_peminjam` | String? | |
| `catatan_proses` | String? | catatan approve/reject/serah terima/pengembalian |
| `foto_serah_url` | String? | foto kondisi saat keluar |
| `foto_kembali_url` | String? | foto kondisi saat kembali |
| `diproses_oleh` | Int? | FK → `users.id` |
| `diambil_oleh` | Int? | FK → `users.id`; pelaku serah terima (peminjam/admin) |
| `dikembalikan_oleh` | Int? | FK → `users.id`; pelaku pengembalian terakhir |
| `diverifikasi_oleh` | Int? | FK → `users.id`; admin yang memverifikasi |
| `diverifikasi_at` | DateTime? | waktu verifikasi; `null` = belum |
| `catatan_verifikasi` | String? | catatan admin saat verifikasi |
| `created_at` | DateTime | default now |
| `updated_at` | DateTime | auto update |

- **Terlambat** adalah status turunan: `status = 'DIPINJAM' AND endOfDayWIB(tgl_kembali_rencana) < now`. Tidak disimpan sebagai kolom.
- **Approval penuh**: saat approve, seluruh `qty_diminta` disetujui. Tidak ada approval parsial di MVP. Jika ingin menyetujui sebagian, tolak lalu minta pengajuan ulang.
- Serah terima boleh kurang dari `qty_diminta` (mis. stok fisik kurang); `qty_diserahkan` mencatat jumlah aktual.

### `peminjaman_detail`

| Kolom | Tipe | Aturan |
|---|---|---|
| `id` | Int | PK |
| `peminjaman_id` | Int | FK → `peminjaman.id` |
| `barang_id` | Int | FK → `barang.id` |
| `qty_diminta` | Int | > 0 |
| `qty_diserahkan` | Int? | diisi saat handover, ≤ `qty_diminta` |
| `qty_kembali_baik` | Int | default `0`, kumulatif |
| `qty_rusak` | Int | default `0`, kumulatif |
| `qty_hilang` | Int | default `0`, kumulatif |
| `catatan_kondisi` | String? | |

- **Unique** `(peminjaman_id, barang_id)`.
- **Outstanding** = `qty_diserahkan - (qty_kembali_baik + qty_rusak + qty_hilang)`.
- **Validasi kumulatif**: `qty_kembali_baik + qty_rusak + qty_hilang ≤ qty_diserahkan`.
- Baris `REDUKSI` / `P3K` tidak wajib kembali (selesai saat handover), tetapi bila ada sisa utuh yang dikembalikan, sisa tersebut dicatat sebagai `qty_kembali_baik` + mutasi `MASUK_KEMBALI`.

### `mutasi_stok` *(append-only ledger)*

| Kolom | Tipe | Aturan |
|---|---|---|
| `id` | Int | PK |
| `barang_id` | Int | FK → `barang.id` |
| `jenis` | String | lihat tabel §4.3 |
| `qty_delta` | Int | positif masuk, negatif keluar; tidak boleh 0 |
| `referensi_tipe` | String | `PEMINJAMAN` \| `OPNAME` \| `MANUAL` \| `IMPORT` |
| `referensi_id` | Int? | id peminjaman/hitung fisik bila ada |
| `catatan` | String? | |
| `dibuat_oleh` | Int | FK → `users.id` |
| `created_at` | DateTime | default now |

Index: `(barang_id, created_at)`, `(referensi_tipe, referensi_id)`.

### `opname_sesi`

| Kolom | Tipe | Aturan |
|---|---|---|
| `id` | Int | PK |
| `judul` | String | mis. "Hitung Fisik Dekorasi Desember" |
| `kategori_id` | Int? | FK → `kategori.id`; `null` = semua kategori |
| `status` | String | `DRAFT` \| `SELESAI` \| `DIBATALKAN` |
| `catatan` | String? | termasuk alasan pembatalan |
| `dibuat_oleh` | Int | FK → `users.id` |
| `selesai_at` | DateTime? | diisi saat finalisasi |
| `created_at` | DateTime | default now |

Aturan: sesi `DRAFT` boleh berlangsung beberapa hari dan **tidak mengunci transaksi**. Waktu snapshot per item dicatat di `opname_detail.dicatat_at`.

### `opname_detail`

| Kolom | Tipe | Aturan |
|---|---|---|
| `id` | Int | PK |
| `opname_sesi_id` | Int | FK → `opname_sesi.id` |
| `barang_id` | Int | FK → `barang.id` |
| `qty_sistem_snapshot` | Int? | `on_hand` saat item **pertama kali dihitung**; `null` = belum dihitung |
| `qty_fisik` | Int? | unit **layak pakai** yang dihitung |
| `qty_fisik_rusak` | Int | default `0`; unit rusak yang ditemukan |
| `selisih` | Int? | `qty_fisik - qty_sistem_snapshot` |
| `koreksi_terakhir` | Int | default `0`; total koreksi yang sudah diterapkan untuk item ini |
| `alasan_selisih` | String? | wajib bila `selisih != 0` |
| `foto_bukti_url` | String? | opsional |
| `dicatat_oleh` | Int? | FK → `users.id` |
| `dicatat_at` | DateTime? | waktu hitung terakhir |

- **Unique** `(opname_sesi_id, barang_id)`.
- `qty_sistem_snapshot = null` berarti item belum dihitung.
- Koreksi diterapkan **saat item dihitung**, bukan saat finalisasi.
- Edit hitungan menerbitkan koreksi tambahan sebesar selisih perubahan (`qty_fisik_baru - qty_fisik_lama`), sehingga total koreksi selalu sama dengan `selisih` akhir.

---

## 4. Aturan Logika Inti

### 4.1 Definisi stok

```
on_hand(b)      = SUM(mutasi_stok.qty_delta WHERE barang_id = b)
outstanding(b)  = SUM(d.qty_diserahkan - d.qty_kembali_baik - d.qty_rusak - d.qty_hilang)
                  untuk detail dengan peminjaman.status = 'DIPINJAM'
owned(b)        = on_hand(b) + outstanding(b)
```

- `on_hand` = unit layak pakai di sekre.
- `owned` = total unit layak pakai yang dimiliki (di sekre + sedang dipinjam).
- Unit rusak/hilang akibat peminjaman sudah keluar dari `on_hand` dan tidak masuk `outstanding`; keberadaannya tercatat di `peminjaman_detail`.

### 4.2 Ketersediaan

Rentang tanggal bersifat **inklusif** dan dihitung pada batas hari WIB:

```
overlap(a, b) = a.mulai <= b.selesai AND a.selesai >= b.mulai
```

**ASET_PINJAM**

```
booked_aset(b, s, e) =
    SUM(qty_diminta)  untuk detail ASET berstatus 'DISETUJUI'
                      yang rentangnya overlap dengan [s, e]
  + SUM(outstanding)  untuk detail ASET berstatus 'DIPINJAM'
                      dengan overlap([tgl_pinjam, GREATEST(tgl_kembali_rencana, NOW())], [s, e])

available_aset(b, s, e) = owned(b) - booked_aset(b, s, e)
```

- `GREATEST(tgl_kembali_rencana, NOW())` membuat barang terlambat tetap dianggap tidak tersedia.
- Hitung di aplikasi agar mudah diuji unit-test dan tidak bergantung pada dialek query kompleks.
- `DIPINJAM` **tidak** dikurangkan dua kali: ia sudah keluar dari `on_hand`, lalu ditambahkan kembali lewat `outstanding`, lalu dikurangkan lewat `booked`.

**HABIS_PAKAI**

```
pending_habis(b) = SUM(qty_diminta) untuk detail HABIS berstatus 'DISETUJUI'
                   yang belum diserahkan (qty_diserahkan IS NULL)
available_habis(b) = on_hand(b) - pending_habis(b)
```

- `DIPINJAM`/`SELESAI` untuk HABIS sudah mengurangi `on_hand` lewat `KELUAR_PAKAI`, jadi tidak dihitung lagi.

**Respons API** minimal berisi: `on_hand`, `outstanding`, `owned`, `booked`, `available`, dan `alasan` bila `available < qty_diminta` (mis. "kurang 1 pada 3–5 Des").

### 4.3 Mutasi per kejadian

| Kejadian | `jenis` | `qty_delta` | `referensi_tipe` | Catatan |
|---|---|---|---|---|
| Saldo awal (UI/seed) | `SALDO_AWAL` | `+qty` | `MANUAL` | satu kali per barang |
| Restock/pembelian | `MASUK_BARU` | `+qty` | `MANUAL` | |
| Serah terima `ASET_PINJAM` | `KELUAR_PINJAM` | `-qty_diserahkan` | `PEMINJAMAN` | |
| Serah terima `HABIS_PAKAI` | `KELUAR_PAKAI` | `-qty_diserahkan` | `PEMINJAMAN` | permanen |
| Pengembalian **baik** | `MASUK_KEMBALI` | `+qty_kembali_baik` | `PEMINJAMAN` | |
| Pengembalian **rusak** | — | — | — | **tidak ada mutasi**; catat di detail |
| Pengembalian **hilang** | — | — | — | **tidak ada mutasi**; catat di detail |
| Rusak saat disimpan | `RUSAK` | `-qty` | `MANUAL` | hanya di luar peminjaman |
| Hilang saat disimpan | `HILANG` | `-qty` | `MANUAL` | hanya di luar peminjaman |
| Reparasi unit rusak | `MASUK_BARU` | `+qty` | `MANUAL` | catatan "reparasi" |
| Finalisasi hitung fisik | `KOREKSI_OPNAME` | `±selisih` | `OPNAME` | hanya bila selisih ≠ 0 |

> **Aturan penting:** jangan menerbitkan `RUSAK` atau `HILANG` saat pengembalian. Unit tersebut sudah dikurangi oleh `KELUAR_PINJAM`; menambah mutasi lagi membuat stok minus.

### 4.4 Hitung Fisik: inkremental tanpa lock

1. Admin membuat sesi → status `DRAFT`. Sistem membuat `opname_detail` untuk semua barang aktif dalam lingkup kategori dengan `qty_sistem_snapshot = null`.
2. Penghitungan boleh dilakukan kapan saja, per item, dan boleh dicicil beberapa hari. **Tidak ada lock global**; transaksi lain tetap berjalan.
3. **Hitungan pertama** untuk item `b`, dalam satu transaksi:
   - baca `on_hand(b)`,
   - set `qty_sistem_snapshot = on_hand(b)`, `qty_fisik`, `qty_fisik_rusak`, `dicatat_oleh`, `dicatat_at`,
   - `selisih = qty_fisik - qty_sistem_snapshot`,
   - bila `selisih != 0`: terbitkan `KOREKSI_OPNAME` dengan `qty_delta = selisih`, `referensi_tipe = 'OPNAME'`, `referensi_id = opname_sesi.id`,
   - set `koreksi_terakhir = selisih`.
4. **Edit hitungan** (snapshot tidak berubah):
   - `delta = qty_fisik_baru - qty_fisik_lama`,
   - bila `delta != 0`: terbitkan `KOREKSI_OPNAME` dengan `qty_delta = delta`,
   - `selisih = qty_fisik_baru - qty_sistem_snapshot`,
   - `koreksi_terakhir = selisih`.
5. **Finalisasi** hanya menutup laporan:
   - set status `SELESAI`, `selesai_at = now`,
   - tidak menerbitkan koreksi baru,
   - boleh ada item yang belum dihitung; laporan menampilkan coverage `dihitung / total`.
6. **Pembatalan** dari `DRAFT` → `DIBATALKAN`. Koreksi yang sudah terbit **tidak** dibatalkan otomatis, karena koreksi adalah hasil hitung fisik; koreksi ulang dilakukan lewat hitungan baru.

**Mengapa aman tanpa lock?** Pembacaan `on_hand` dan penulisan koreksi terjadi dalam satu transaksi per item. Transaksi lain hanya menggeser saldo. Contoh:

```
snapshot 10, hitung 8        → koreksi -2, on_hand 8
barang dipinjam 1            → on_hand 7
edit hitungan menjadi 9      → delta +1, on_hand 8
```

Fisik 9 dikurangi 1 yang sedang dipinjam = 8. Konsisten.

**Definisi hitung:** `qty_fisik` hanya menghitung unit **layak pakai**. Unit rusak yang ditemukan dihitung di `qty_fisik_rusak` dan tidak memengaruhi `selisih`. Ini harus disosialisasikan ke petugas.

### 4.5 Pengembalian parsial

- Setiap pengembalian menambah nilai kumulatif `qty_kembali_baik`, `qty_rusak`, `qty_hilang`.
- Validasi: total kumulatif ≤ `qty_diserahkan`.
- `outstanding` dihitung ulang setelah setiap pengembalian.
- Peminjaman menjadi `SELESAI` ketika seluruh detail `ASET_PINJAM` memiliki `outstanding = 0`; isi `tgl_kembali_aktual`.
- Detail `HABIS_PAKAI` tidak menerima pengembalian.

### 4.6 Timezone

- Semua `DateTime` disimpan UTC.
- Input tanggal dari UI (`YYYY-MM-DD`) diubah ke `startOfDayWIB` / `endOfDayWIB` sebelum disimpan/dibandingkan.
- Overdue: `endOfDayWIB(tgl_kembali_rencana) < now`.
- Wajib ada test di sekitar pergantian hari WIB.

### 4.7 Transaksi & konkurensi

- Bungkus approve, serah terima, pengembalian, mutasi manual, dan penghitungan hitung fisik dalam `prisma.$transaction`.
- Khusus hitung fisik: baca `on_hand` dan tulis `KOREKSI_OPNAME` dalam transaksi yang sama, per item.
- Cek ulang ketersediaan **di dalam** transaksi sebelum approve/serah terima.
- Gunakan transaksi Prisma dengan row lock `SELECT ... FOR UPDATE` (MySQL) atau `isolationLevel: 'Serializable'` bila dibutuhkan.
- Unique constraint mencegah duplikasi baris.

### 4.8 Append-only

- Tidak ada endpoint/service update/delete untuk `mutasi_stok`.
- Koreksi hanya lewat baris baru (`KOREKSI_OPNAME` atau mutasi manual).
- Test: memastikan repository tidak mengekspos operasi ubah/hapus.
- Opsional (MySQL): trigger `BEFORE UPDATE/DELETE` yang melempar error.

### 4.9 Transisi status peminjaman

| Dari | Aksi | Ke | Efek stok |
|---|---|---|---|
| — | buat | `MENUNGGU` | tidak ada |
| `MENUNGGU` | approve | `DISETUJUI` | tidak ada (reservasi) |
| `MENUNGGU` | reject | `DITOLAK` | tidak ada |
| `MENUNGGU` | cancel (peminjam) | `DIBATALKAN` | tidak ada |
| `DISETUJUI` | serah terima (peminjam pemilik atau admin) | `DIPINJAM` | `KELUAR_PINJAM` / `KELUAR_PAKAI` |
| `DISETUJUI` | cancel (admin) | `DIBATALKAN` | tidak ada |
| `DIPINJAM` | kembali sebagian (peminjam pemilik atau admin) | `DIPINJAM` | `MASUK_KEMBALI` untuk yang baik |
| `DIPINJAM` | kembali lunas (peminjam pemilik atau admin) | `SELESAI` | `MASUK_KEMBALI` untuk yang baik |
| `DIPINJAM` | (turunan) terlambat | `DIPINJAM` + flag | tidak ada |

- Peminjaman yang seluruh detailnya `HABIS_PAKAI` langsung `SELESAI` setelah serah terima.
- Status terminal (`DITOLAK`, `SELESAI`, `DIBATALKAN`) tidak dapat berpindah lagi.
- Verifikasi admin mengisi `diverifikasi_oleh`/`diverifikasi_at` dan melepas `qty_menunggu_verifikasi` menjadi 0. Verifikasi tidak menerbitkan mutasi stok baru; ia mengubah ketersediaan barang kembali baik.

### 4.10 Self-service & verifikasi

- Serah terima dan pengembalian bisa dilakukan peminjam sendiri lewat kode pinjam + PIN atau oleh admin; keduanya memakai service yang sama. `diambil_oleh`/`dikembalikan_oleh` mencatat pelaku.
- Foto bukti opsional pada tahap awal; timestamp server selalu dicatat.
- Barang kembali baik dicatat lewat `MASUK_KEMBALI` (stok fisik bertambah) dan `qty_menunggu_verifikasi` bertambah. Unit ini **belum tersedia** untuk dipinjam.
- Admin memverifikasi lewat `diverifikasi_oleh`/`diverifikasi_at`/`catatan_verifikasi`; verifikasi mengosongkan `qty_menunggu_verifikasi` sehingga unit bisa dipinjam kembali. Verifikasi tidak membuat mutasi stok baru.
- Dashboard admin menampilkan daftar peminjaman yang memiliki unit menunggu verifikasi.
- Bila verifikasi menemukan ketidaksesuaian, admin menindaklanjuti lewat mutasi manual/hitung fisik sesuai kasus. Tidak ada pembalikan otomatis yang tersembunyi.

**Batasan yang harus ditulis di artikel:** tanpa pengawasan fisik saat self-service, kebenaran awal bergantung pada timestamp, pelaku, dan verifikasi admin. Bukti foto memperkuat audit saat diaktifkan. Ini keterbatasan yang harus dilaporkan jujur.

### 4.11 RBAC

Matriks lengkap ada di [`API.md`](./API.md). Ringkas: `PEMINJAM` hanya self-service via kode pinjam + PIN, `ADMIN` semua transaksi dan verifikasi. Role `KETUA` dihapus; ketua menggunakan akun `ADMIN`.

---

## 5. Kasus Uji Wajib (unit/integration)

| # | Skenario | Ekspektasi |
|---|---|---|
| 1 | 10 dimiliki, 4 `DIPINJAM`, minta hari ini | `available = 6` |
| 2 | 10 dimiliki, 4 `DIPINJAM` jatuh tempo kemarin | `available = 6` (tetap diblokir) |
| 3 | 10 dimiliki, 6 `DISETUJUI` overlap | `available = 4` |
| 4 | 10 dimiliki, 4 dipinjam kembali sebelum tanggal mulai | `available = 10` |
| 5 | 10 dimiliki, 4 `DIPINJAM` + 3 `DISETUJUI` overlap | `available = 3` |
| 6 | Serah terima 4, kembali 3 baik + 1 rusak | `on_hand` +3, **tanpa** mutasi `RUSAK` |
| 7 | Serah terima 4, kembali 3, 1 hilang | `on_hand` +3, **tanpa** mutasi `HILANG` |
| 8 | Hitung Fisik: snapshot 7, fisik 6 | `selisih = -1`, terbit `KOREKSI_OPNAME -1` saat hitung |
| 9 | Hitung Fisik: edit hitungan 6 → 9 | delta `+3`; total koreksi `+2` = selisih akhir |
| 10 | Transaksi berjalan saat hitung fisik `DRAFT` | tetap `200` (tanpa lock) |
| 11 | Peminjam mencatat serah terima miliknya | `200`, `diambil_oleh` = peminjam |
| 12 | Peminjam mencatat serah terima milik orang lain | `403` |
| 13 | Pengembalian melebihi `qty_diserahkan` | HTTP `422` |
| 14 | Admin memverifikasi peminjaman | `diverifikasi_at` terisi, `qty_menunggu_verifikasi` menjadi 0, tidak ada mutasi stok baru |
| 15 | Update/delete `mutasi_stok` | tidak tersedia (route/service) |

---

## 6. Checklist Implementasi

- [ ] `schema.prisma` sesuai tabel di atas, semua status `String`.
- [ ] `on_hand`, `outstanding`, `owned` diimplementasikan sebagai fungsi service, bukan kolom.
- [ ] `availabilityService` + 5 test skenario §5.
- [ ] `ledgerService` dengan whitelist `jenis` dan aturan §4.3.
- [ ] `loanService` (approve, serah terima self-service, kembali, verifikasi) memakai transaksi.
- [ ] `opnameService` (snapshot per item, koreksi langsung, delta edit, finalisasi, batal).
- [ ] Cek otorisasi: peminjam hanya boleh aksi pada peminjaman miliknya.
- [ ] Helper timezone WIB + test batas hari.
- [ ] Tidak ada route update/delete mutasi.

---

## 7. Dokumen Terkait

- [`RENCANA.md`](./RENCANA.md) — scope, jadwal, evaluasi.
- [`API.md`](./API.md) — endpoint, RBAC, kontrak request/response.
- [`UJI.md`](./UJI.md) — protokol pengujian, black box, EUCS.
