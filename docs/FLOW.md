# FLOW.md - Alur Aplikasi

Acuan alur UI untuk peminjam (self-service) dan admin. Selaras dengan implementasi aktual.

## 1. Alur Status Peminjaman

```mermaid
stateDiagram-v2
    [*] --> MENUNGGU : Peminjam ajukan
    MENUNGGU --> DISETUJUI : Admin setujui
    MENUNGGU --> DITOLAK : Admin tolak (+ alasan)
    MENUNGGU --> DIBATALKAN : Batal (peminjam/admin)

    DISETUJUI --> DIBATALKAN : Admin batal
    DISETUJUI --> DIPINJAM : Serah terima ada ASET_PINJAM
    DISETUJUI --> SELESAI : Serah terima hanya HABIS_PAKAI/REDUKSI/P3K

    DIPINJAM --> DIPINJAM : Pengembalian parsial
    DIPINJAM --> SELESAI : Semua unit aset sudah kembali

    SELESAI --> SELESAI : Verifikasi admin (melepas status menunggu verifikasi)
```

Catatan: **Terverifikasi** bukan status peminjaman terpisah. Setelah barang kembali baik dicatat, unit masuk status **menunggu verifikasi**; admin memverifikasi agar unit bisa dipinjam lagi.

## 2. Alur Peminjam (Self-Service)

1. **Katalog (`/`)**: lihat barang, stok tersedia hari ini, dan estimasi kembali.
2. **Ajukan (`/pinjam`)**: isi identitas, kegiatan, tanggal rencana, barang+qty. Sistem membuat `kode_pinjam` + `pin_akses`.
3. **Lacak/Kelola (`/lacak`)**: masukkan kode+PIN.
   - `MENUNGGU`: bisa batalkan.
   - `DISETUJUI`: bisa catat serah terima mandiri (qty diserahkan, foto opsional).
   - `DIPINJAM`: bisa catat pengembalian (baik/rusak/hilang; foto opsional).
4. **Pengembalian baik**: stok fisik bertambah, tetapi barang **menunggu verifikasi admin** sebelum bisa dipinjam orang lain.

## 3. Alur Admin

| Halaman | Route | Fungsi |
|---|---|---|
| Dashboard | `/admin` | Ringkasan barang/unit/antrean |
| Kelola Barang & Stok | `/admin/barang` | CRUD barang, foto, mutasi manual, riwayat ledger |
| Kelola Peminjaman | `/admin/peminjaman` | Approve/reject, serah terima, pengembalian, verifikasi |
| Hitung Fisik | `/admin/opname` | Sesi hitung fisik, input per item, laporan selisih |

### Tugas utama admin

- **Persetujuan**: cek ulang ketersediaan saat approve.
- **Serah terima/pengembalian**: bisa dicatat admin atau peminjam (self-service).
- **Verifikasi**: periksa barang kembali baik; klik Tandai Terverifikasi untuk melepas status menunggu verifikasi. Verifikasi tidak membuat mutasi stok baru.
- **Hitung fisik**: snapshot per item saat pertama dihitung; koreksi memakai delta `KOREKSI_OPNAME`.

## 4. Ketua

Role `KETUA` tidak dipakai di sistem. Ketua menggunakan akun admin untuk melihat/mengelola sesuai kebutuhan.
