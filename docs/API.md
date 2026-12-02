# API.md - Kontrak API (Implementasi Aktual)

Dokumen ini menjelaskan endpoint yang **saat ini terimplementasi** di `server/`. Jika ada perbedaan dengan dokumen lama, yang berlaku adalah kode dan dokumen ini.

## Konvensi

- Base URL lokal: `http://localhost:5000/api`
- Format: JSON. Upload foto memakai `multipart/form-data`.
- Auth admin: `Authorization: Bearer <JWT>`.
- Error: `{ "error": "pesan" }` dengan HTTP status sesuai kasus.
- Tanggal input rencana: `YYYY-MM-DD` (diinterpretasikan WIB oleh server).
- Stok diturunkan dari ledger `mutasi_stok`; `barang` tidak menyimpan kolom stok.

## Role & Akses

| Aktor | Cara akses | Hak akses |
|---|---|---|
| Guest/Peminjam | Tanpa login, pakai `kode_pinjam` + `pin_akses` | Ajukan, lacak, batalkan pengajuan MENUNGGU, serah terima/kembali miliknya sendiri |
| Admin | Login JWT (`role=ADMIN`) | Kelola master barang/kategori, approve/reject, proses serah terima/kembali, verifikasi barang kembali, hitung fisik, lihat mutasi |
| Sistem | Akun teknis DB (`role=SISTEM`) | Bukan untuk login; dipakai sebagai penulis teknis ledger aksi self-service |

Catatan: role `KETUA` dihapus. Ketua menggunakan akun `ADMIN`.

## Endpoint

### Auth
| Method | Path | Auth | Keterangan |
|---|---|---|---|
| POST | `/auth/login` | - | Body `{email,password}`. Return `{token,user}` |
| GET | `/auth/me` | Bearer | Profil user dari token |

### Kategori
| Method | Path | Auth | Keterangan |
|---|---|---|---|
| GET | `/kategori` | - | Daftar kategori |
| POST | `/kategori` | Admin | Buat kategori |
| PATCH | `/kategori/:id` | Admin | Ubah kategori |
| DELETE | `/kategori/:id` | Admin | Hapus kategori |

### Barang
| Method | Path | Auth | Keterangan |
|---|---|---|---|
| GET | `/barang` | - | Daftar barang aktif. Query: `q,kategori_id,sifat_barang,page,limit`. Response menyertakan `on_hand, tersedia_hari_ini, sedang_dipinjam, menunggu_verifikasi, estimasi_kembali` |
| GET | `/barang/jadwal?q=` | - | Jadwal peminjaman publik per barang (tanpa PII) |
| GET | `/barang/:id` | - | Detail barang + `on_hand` |
| GET | `/barang/:id/ketersediaan?mulai=YYYY-MM-DD&selesai=YYYY-MM-DD` | - | Cek ketersediaan rentang tanggal. Return `on_hand,outstanding,owned,booked,quarantined,available` |
| POST | `/barang` | Admin | Buat barang; bisa isi `stok_awal` (mencatat `SALDO_AWAL`) |
| PATCH | `/barang/:id` | Admin | Ubah data barang |
| DELETE | `/barang/:id` | Admin | Soft delete (`is_active=false`) |
| POST | `/barang/:id/foto` | Admin | Upload foto (`multipart`, field `foto`) |
| DELETE | `/barang/:id/foto` | Admin | Hapus foto |
| GET | `/barang/:id/mutasi` | Admin | Riwayat ledger barang |
| POST | `/barang/:id/mutasi` | Admin | Mutasi manual. Body `{jenis:"MASUK_BARU|RUSAK|HILANG", qty, catatan}` |

### Peminjaman
| Method | Path | Auth | Keterangan |
|---|---|---|---|
| POST | `/peminjaman` | - | Ajukan peminjaman. Return data termasuk `kode_pinjam` dan `pin_akses` |
| POST | `/peminjaman/lacak` | - | Body `{kode_pinjam,pin_akses}`. Return detail peminjaman |
| GET | `/peminjaman` | Admin | Daftar peminjaman. Query: `status`, `perlu_verifikasi=true` |
| PATCH | `/peminjaman/:id/approve` | Admin | Setujui (cek ulang ketersediaan) |
| PATCH | `/peminjaman/:id/reject` | Admin | Tolak; body butuh `catatan_proses` |
| PATCH | `/peminjaman/:id/verifikasi` | Admin | Verifikasi barang kembali; melepas unit dari status menunggu verifikasi |
| PATCH | `/peminjaman/:kode/cancel` | Admin atau PIN | Batalkan. Self-service hanya untuk status MENUNGGU dan wajib `pin_akses` |
| POST | `/peminjaman/:kode/serah-terima` | Admin atau PIN | Catat barang diambil. Body JSON atau multipart; field `items` berisi `{barang_id,qty_diserahkan}`. Kurangi stok via ledger |
| POST | `/peminjaman/:kode/kembali` | Admin atau PIN | Catat pengembalian. `items`: `{barang_id,qty_kembali_baik,qty_rusak,qty_hilang}`. Barang baik menambah stok tapi **menunggu verifikasi** |

### Hitung Fisik / Opname
Semua endpoint opname butuh Admin.

| Method | Path | Keterangan |
|---|---|---|
| GET | `/opname` | Daftar sesi + progres |
| POST | `/opname` | Buat sesi draft. Body `{judul,kategori_id?,catatan?}` |
| GET | `/opname/:id` | Detail sesi + item + `on_hand_sekarang` |
| PUT | `/opname/:id/item/:barangId` | Simpan hitungan item. Body `{qty_fisik,qty_fisik_rusak?,alasan_selisih?}`. Alasan wajib jika selisih != 0 |
| POST | `/opname/:id/finalisasi` | Tutup sesi menjadi SELESAI |
| POST | `/opname/:id/batal` | Batalkan sesi DRAFT |
| GET | `/opname/:id/laporan` | Ringkasan akurasi/cakupan dan daftar selisih |

## Aturan Bisnis Penting

1. **Ledger append-only**: stok fisik = `SUM(qty_delta)` dari `mutasi_stok`.
2. **Ketersediaan berbasis rentang tanggal**: booking DISETUJUI overlap, DIPINJAM outstanding (overdue diperpanjang sampai hari ini), dan unit menunggu verifikasi mengurangi `available`.
3. **Gate verifikasi pengembalian**: saat pengembalian baik dicatat, sistem menerbitkan `MASUK_KEMBALI` (stok fisik bertambah) dan menaikkan `qty_menunggu_verifikasi`. Unit tersebut belum boleh dipinjam sampai admin memanggil endpoint verifikasi.
4. **Rusak/hilang saat peminjaman**: dicatat di `peminjaman_detail`, tidak menerbitkan mutasi RUSAK/HILANG terpisah agar tidak double-deduct.
5. **Hitung fisik inkremental**: snapshot per item saat hitungan pertama; edit hitungan menerbitkan delta koreksi. Tidak ada global lock.
6. **Self-service aman**: token non-admin tidak bisa bypass PIN; endpoint PIN memiliki rate limit.
7. **Idempotensi/konkurensi**: operasi stok kritis memakai transaksi Serializable dengan retry deadlock.
