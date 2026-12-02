# Inventaris BEM

Sistem informasi inventaris BEM dengan fokus **rekonsiliasi data**: ledger mutasi stok (*append-only*), hitung fisik berkala, dan ketersediaan berbasis rentang tanggal.

## Status

Implementasi aktif (pra-deploy). Fitur inti tersedia: katalog, pengajuan/lacak via kode+PIN, approve/reject, serah terima, pengembalian dengan **verifikasi admin sebelum barang bisa dipinjam lagi**, hitung fisik, dan ledger mutasi.

## Stack

- **Frontend:** React + Vite + Tailwind/DaisyUI (`client/`)
- **Backend:** Express + Prisma (`server/`)
- **Database:** MySQL
- **Media:** Cloudinary (opsional; foto belum wajib)
- **Auth:** JWT + bcrypt (admin), kode pinjam + PIN (peminjam self-service)

## Prinsip Inti

1. `barang` tidak punya kolom stok; stok fisik = `SUM(mutasi_stok.qty_delta)`.
2. `mutasi_stok` append-only; koreksi lewat baris baru.
3. Rusak/hilang saat peminjaman dicatat di `peminjaman_detail`, bukan mutasi rusak/hilang terpisah.
4. Ketersediaan memakai overlap rentang tanggal, outstanding overdue, dan unit menunggu verifikasi.
5. Barang kembali baik menambah stok fisik, tetapi **belum bisa dipinjam** sampai admin verifikasi.
6. Hitung fisik inkremental: snapshot per item, koreksi delta, tanpa lock global.

## Menjalankan Lokal

### Server
```bash
cd server
cp .env.example .env   # isi DATABASE_URL, JWT_SECRET, PORT
npm install
npm run setup          # generate Prisma client + buat tabel + seed 2 admin & kategori
npm run dev
```

### Client
```bash
cd client
npm install
npm run dev
```

Default admin seed: `admin25` / `adminKemakom25` dan `adminFajar` / `J4rsss`.

## Dokumen

| Dokumen | Isi |
|---|---|
| [`docs/RENCANA.md`](docs/RENCANA.md) | Scope, jadwal, risiko |
| [`docs/ERD.md`](docs/ERD.md) | Model data dan aturan bisnis |
| [`docs/API.md`](docs/API.md) | Kontrak API aktual |
| [`docs/FLOW.md`](docs/FLOW.md) | Alur pengguna/admin |
| [`docs/UJI.md`](docs/UJI.md) | Protokol evaluasi |

## Istilah UI

- **Hitung Fisik** = *stock opname* (UI). Nama teknis kode/API tetap `opname_*`.
- **Menunggu verifikasi** = barang kembali baik sudah tercatat, tapi perlu dicek admin sebelum bisa dipinjam lagi.
