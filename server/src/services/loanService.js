import crypto from 'crypto';
import prisma from '../utils/prisma.js';
import { serializable } from '../utils/tx.js';
import { checkAvailability, isHabisPakai } from './availabilityService.js';
import { recordMutation } from './ledgerService.js';
import { startOfDayWIB, endOfDayWIB, isOverdue } from '../utils/dateWIB.js';

function generateKodePinjam() {
  const now = new Date();
  const ymd = now.toISOString().slice(0, 10).replace(/-/g, '');
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `PJM-${ymd}-${rand}`;
}

function generatePinAkses() {
  return String(Math.floor(1000 + Math.random() * 9000));
}

function httpError(message, status = 400) {
  const err = new Error(message);
  err.status = status;
  return err;
}

/**
 * Tentukan akun teknis yang menulis ledger + pelaku sebenarnya.
 * Self-service tidak punya akun pengguna, jadi `dibuat_oleh` memakai akun
 * sistem/admin teknis, sedangkan `aktor_tipe` & `aktor_nama` mencatat
 * peminjam yang benar-benar melakukan aksi.
 */
async function resolveLedgerActor(tx, adminId, peminjamNama) {
  if (adminId) {
    const admin = await tx.user.findUnique({
      where: { id: adminId },
      select: { nama: true },
    });
    return {
      dibuatOleh: adminId,
      aktorTipe: 'ADMIN',
      aktorNama: admin?.nama || 'Admin',
    };
  }

  const systemUser =
    (await tx.user.findFirst({
      where: { role: 'SISTEM', is_active: true },
      orderBy: { id: 'asc' },
      select: { id: true, nama: true },
    })) ||
    (await tx.user.findFirst({
      where: { role: 'ADMIN', is_active: true },
      orderBy: { id: 'asc' },
      select: { id: true, nama: true },
    }));

  if (!systemUser) throw httpError('Akun admin sistem belum tersedia', 500);

  return {
    dibuatOleh: systemUser.id,
    aktorTipe: 'PEMINJAM',
    aktorNama: peminjamNama,
  };
}

// Buat pengajuan peminjaman baru tanpa login (menghasilkan Kode Pinjam + PIN 4 digit)
export async function createPeminjaman(payload) {
  const startWIB = startOfDayWIB(payload.tgl_pinjam_rencana);
  const endWIB = endOfDayWIB(payload.tgl_kembali_rencana);
  if (Number.isNaN(startWIB.getTime()) || Number.isNaN(endWIB.getTime()) || endWIB < startWIB) {
    throw httpError('Tanggal kembali tidak boleh sebelum tanggal pinjam', 400);
  }

  const barangIds = payload.items.map((i) => i.barang_id);

  return serializable(async (tx) => {
    const availMap = await checkAvailability(barangIds, startWIB, endWIB, tx);

    for (const item of payload.items) {
      const info = availMap.get(item.barang_id);
      if (!info) throw httpError(`Barang ID ${item.barang_id} tidak ditemukan`, 404);
      if (info.available < item.qty_diminta) {
        throw httpError(
          `Stok "${info.barang.nama}" tidak cukup (tersedia ${info.available}, diminta ${item.qty_diminta})`,
          409
        );
      }
    }

    const kode_pinjam = generateKodePinjam();
    const pin_akses = generatePinAkses();

    return tx.peminjaman.create({
      data: {
        kode_pinjam,
        pin_akses,
        nama_peminjam: payload.nama_peminjam,
        nim_peminjam: payload.nim_peminjam,
        no_wa_peminjam: payload.no_wa_peminjam,
        kegiatan: payload.kegiatan,
        tgl_pinjam_rencana: startWIB,
        tgl_kembali_rencana: endWIB,
        catatan_peminjam: payload.catatan_peminjam || null,
        status: 'MENUNGGU',
        detail: {
          create: payload.items.map((i) => ({
            barang_id: i.barang_id,
            qty_diminta: i.qty_diminta,
          })),
        },
      },
      include: {
        detail: {
          include: {
            barang: {
              select: {
                id: true,
                kode_barang: true,
                nama: true,
                satuan: true,
                sifat_barang: true,
              },
            },
          },
        },
      },
    });
  });
}

// Lacak peminjaman menggunakan Kode Pinjam + PIN akses
export async function getPeminjamanByKodeAndPin(kodePinjam, pinAkses) {
  const p = await prisma.peminjaman.findUnique({
    where: { kode_pinjam: kodePinjam },
    include: {
      detail: {
        include: {
          barang: {
            select: {
              id: true,
              kode_barang: true,
              nama: true,
              satuan: true,
              sifat_barang: true,
              foto_url: true,
            },
          },
        },
      },
    },
  });
  if (!p || p.pin_akses !== pinAkses) {
    throw httpError('Kode pinjam atau PIN salah', 401);
  }
  return { ...p, terlambat: isOverdue(p.tgl_kembali_rencana, p.status) };
}

// Admin menyetujui pengajuan: cek ulang ketersediaan stok dalam transaksi DB
export async function approvePeminjaman(id, adminId, catatanProses = null) {
  return serializable(async (tx) => {
    const p = await tx.peminjaman.findUnique({
      where: { id },
      include: { detail: true },
    });
    if (!p) throw httpError('Peminjaman tidak ditemukan', 404);
    if (p.status !== 'MENUNGGU') {
      throw httpError(`Tidak bisa menyetujui status ${p.status}`, 409);
    }

    const availMap = await checkAvailability(
      p.detail.map((d) => d.barang_id),
      p.tgl_pinjam_rencana,
      p.tgl_kembali_rencana,
      tx
    );

    for (const d of p.detail) {
      const info = availMap.get(d.barang_id);
      if (!info || info.available < d.qty_diminta) {
        throw httpError(
          `Stok "${info?.barang?.nama || d.barang_id}" tidak mencukupi lagi (tersedia ${info?.available ?? 0})`,
          409
        );
      }
    }

    return tx.peminjaman.update({
      where: { id },
      data: {
        status: 'DISETUJUI',
        diproses_oleh: adminId,
        tgl_diproses: new Date(),
        catatan_proses: catatanProses,
      },
    });
  });
}

export async function rejectPeminjaman(id, adminId, catatanProses) {
  return serializable(async (tx) => {
    const p = await tx.peminjaman.findUnique({ where: { id } });
    if (!p) throw httpError('Peminjaman tidak ditemukan', 404);
    if (p.status !== 'MENUNGGU') {
      throw httpError(`Tidak bisa menolak status ${p.status}`, 409);
    }
    return tx.peminjaman.update({
      where: { id },
      data: {
        status: 'DITOLAK',
        diproses_oleh: adminId,
        tgl_diproses: new Date(),
        catatan_proses: catatanProses,
      },
    });
  });
}

export async function cancelPeminjaman(kodePinjam, { adminId = null, pinAkses = null }) {
  return serializable(async (tx) => {
    const p = await tx.peminjaman.findUnique({ where: { kode_pinjam: kodePinjam } });
    if (!p) throw httpError('Peminjaman tidak ditemukan', 404);

    if (!adminId) {
      if (!pinAkses || p.pin_akses !== pinAkses) throw httpError('PIN salah', 401);
      if (p.status !== 'MENUNGGU') {
        throw httpError('Hanya pengajuan MENUNGGU yang bisa dibatalkan', 409);
      }
    } else if (!['MENUNGGU', 'DISETUJUI'].includes(p.status)) {
      throw httpError(`Tidak bisa membatalkan status ${p.status}`, 409);
    }

    return tx.peminjaman.update({
      where: { id: p.id },
      data: { status: 'DIBATALKAN' },
    });
  });
}

// Catat pengambilan barang (serah terima): mengurangi on_hand lewat mutasi KELUAR_PINJAM / KELUAR_PAKAI
export async function serahTerimaPeminjaman(
  kodePinjam,
  { adminId = null, pinAkses = null, items, fotoSerahUrl = null, catatanProses = null }
) {
  return serializable(async (tx) => {
    const p = await tx.peminjaman.findUnique({
      where: { kode_pinjam: kodePinjam },
      include: { detail: { include: { barang: true } } },
    });
    if (!p) throw httpError('Peminjaman tidak ditemukan', 404);

    if (!adminId && (!pinAkses || p.pin_akses !== pinAkses)) {
      throw httpError('PIN akses salah', 401);
    }
    if (p.status !== 'DISETUJUI') {
      throw httpError(
        `Serah terima hanya untuk status DISETUJUI (saat ini ${p.status})`,
        409
      );
    }

    const availMap = await checkAvailability(
      p.detail.map((d) => d.barang_id),
      p.tgl_pinjam_rencana,
      p.tgl_kembali_rencana,
      tx
    );

    const actor = await resolveLedgerActor(tx, adminId, p.nama_peminjam);

    let hasAsetPinjam = false;
    let totalDiserahkan = 0;

    for (const d of p.detail) {
      const inputItem = items?.find((i) => i.barang_id === d.barang_id);
      const qtyDiserahkan = inputItem ? inputItem.qty_diserahkan : d.qty_diminta;

      if (!Number.isInteger(qtyDiserahkan) || qtyDiserahkan < 0 || qtyDiserahkan > d.qty_diminta) {
        throw httpError(
          `Qty diserahkan untuk "${d.barang.nama}" harus bilangan bulat 0..${d.qty_diminta}`,
          422
        );
      }

      const info = availMap.get(d.barang_id);
      // Status masih DISETUJUI, jadi qty pengajuan ini sendiri masih terhitung
      // sebagai booking. Tambahkan kembali agar tidak menolak pengambilan yang sah.
      const maxTersedia = (info?.available ?? 0) + d.qty_diminta;
      if (qtyDiserahkan > maxTersedia || qtyDiserahkan > (info?.on_hand ?? 0)) {
        throw httpError(`Stok fisik "${d.barang.nama}" berubah/tidak mencukupi`, 409);
      }

      await tx.peminjamanDetail.update({
        where: { id: d.id },
        data: { qty_diserahkan: qtyDiserahkan },
      });

      const habis = isHabisPakai(d.barang.sifat_barang);
      if (!habis && qtyDiserahkan > 0) hasAsetPinjam = true;
      totalDiserahkan += qtyDiserahkan;

      if (qtyDiserahkan > 0) {
        await recordMutation(
          {
            barang_id: d.barang_id,
            jenis: habis ? 'KELUAR_PAKAI' : 'KELUAR_PINJAM',
            qty_delta: -qtyDiserahkan,
            referensi_tipe: 'PEMINJAMAN',
            referensi_id: p.id,
            catatan: `Serah terima ${p.kode_pinjam} (${p.nama_peminjam})`,
            aktor_tipe: actor.aktorTipe,
            aktor_nama: actor.aktorNama,
            dibuat_oleh: actor.dibuatOleh,
          },
          tx
        );
      }
    }

    if (totalDiserahkan === 0) {
      throw httpError('Minimal satu barang harus diserahkan', 422);
    }

    const nextStatus = hasAsetPinjam ? 'DIPINJAM' : 'SELESAI';

    return tx.peminjaman.update({
      where: { id: p.id },
      data: {
        status: nextStatus,
        tgl_serah_terima: new Date(),
        ...(nextStatus === 'SELESAI' ? { tgl_kembali_aktual: new Date() } : {}),
        foto_serah_url: fotoSerahUrl || p.foto_serah_url,
        // Null berarti aksi dilakukan lewat self-service (bukan akun admin).
        diambil_oleh: adminId || null,
        catatan_proses: catatanProses || p.catatan_proses,
      },
    });
  });
}

/**
 * Catat pengembalian barang (parsial/penuh) atau sisa reduksi/P3K.
 *
 * Stok fisik langsung bertambah lewat MASUK_KEMBALI, tetapi unit baik
 * ditandai `qty_menunggu_verifikasi` sehingga belum bisa dipinjamkan lagi
 * sampai admin memverifikasi kondisi fisiknya.
 */
export async function kembalikanPeminjaman(
  kodePinjam,
  { adminId = null, pinAkses = null, items, fotoKembaliUrl = null, catatanProses = null }
) {
  return serializable(async (tx) => {
    const p = await tx.peminjaman.findUnique({
      where: { kode_pinjam: kodePinjam },
      include: { detail: { include: { barang: true } } },
    });
    if (!p) throw httpError('Peminjaman tidak ditemukan', 404);

    if (!adminId && (!pinAkses || p.pin_akses !== pinAkses)) {
      throw httpError('PIN akses salah', 401);
    }
    if (!['DIPINJAM', 'SELESAI'].includes(p.status)) {
      throw httpError(`Pengembalian tidak valid untuk status ${p.status}`, 409);
    }

    const actor = await resolveLedgerActor(tx, adminId, p.nama_peminjam);
    let totalDiproses = 0;

    for (const inputItem of items) {
      const d = p.detail.find((row) => row.barang_id === inputItem.barang_id);
      if (!d) throw httpError(`Barang ID ${inputItem.barang_id} tidak ada di peminjaman ini`, 404);

      const baik = inputItem.qty_kembali_baik ?? 0;
      const rusak = inputItem.qty_rusak ?? 0;
      const hilang = inputItem.qty_hilang ?? 0;

      if (![baik, rusak, hilang].every(Number.isInteger)) {
        throw httpError('Jumlah pengembalian harus bilangan bulat', 422);
      }
      if (baik < 0 || rusak < 0 || hilang < 0) {
        throw httpError('Jumlah pengembalian tidak boleh negatif', 422);
      }
      if (baik + rusak + hilang === 0) continue;

      const habis = isHabisPakai(d.barang.sifat_barang);
      if (habis && (rusak > 0 || hilang > 0)) {
        throw httpError('Barang reduksi/P3K hanya bisa mencatat sisa utuh kembali', 422);
      }

      const newBaik = d.qty_kembali_baik + baik;
      const newRusak = d.qty_rusak + rusak;
      const newHilang = d.qty_hilang + hilang;
      const diserahkan = d.qty_diserahkan ?? 0;

      if (newBaik + newRusak + newHilang > diserahkan) {
        throw httpError(
          `Total kembali untuk "${d.barang.nama}" melebihi jumlah diserahkan (${diserahkan})`,
          422
        );
      }

      await tx.peminjamanDetail.update({
        where: { id: d.id },
        data: {
          qty_kembali_baik: newBaik,
          qty_rusak: newRusak,
          qty_hilang: newHilang,
          qty_menunggu_verifikasi: d.qty_menunggu_verifikasi + baik,
          catatan_kondisi: inputItem.catatan_kondisi || d.catatan_kondisi,
        },
      });

      // HANYA unit kembali baik yang menerbitkan MASUK_KEMBALI.
      // Rusak/hilang akibat peminjaman TIDAK diterbitkan mutasi lagi agar
      // tidak double-deduct; kondisinya tercatat di peminjaman_detail.
      if (baik > 0) {
        await recordMutation(
          {
            barang_id: d.barang_id,
            jenis: 'MASUK_KEMBALI',
            qty_delta: baik,
            referensi_tipe: 'PEMINJAMAN',
            referensi_id: p.id,
            catatan: habis
              ? `Sisa utuh reduksi/P3K kembali (${p.kode_pinjam})`
              : `Pengembalian baik, menunggu verifikasi admin (${p.kode_pinjam})`,
            aktor_tipe: actor.aktorTipe,
            aktor_nama: actor.aktorNama,
            dibuat_oleh: actor.dibuatOleh,
          },
          tx
        );
      }

      totalDiproses += baik + rusak + hilang;
    }

    if (totalDiproses === 0) {
      throw httpError('Tidak ada jumlah pengembalian yang dicatat', 422);
    }

    const updatedDetails = await tx.peminjamanDetail.findMany({
      where: { peminjaman_id: p.id },
      include: { barang: true },
    });

    const allAsetDone = updatedDetails
      .filter((d) => !isHabisPakai(d.barang.sifat_barang))
      .every(
        (d) =>
          (d.qty_diserahkan ?? 0) -
            (d.qty_kembali_baik + d.qty_rusak + d.qty_hilang) ===
          0
      );

    return tx.peminjaman.update({
      where: { id: p.id },
      data: {
        status: allAsetDone ? 'SELESAI' : 'DIPINJAM',
        ...(allAsetDone ? { tgl_kembali_aktual: new Date() } : {}),
        foto_kembali_url: fotoKembaliUrl || p.foto_kembali_url,
        dikembalikan_oleh: adminId || null,
        catatan_proses: catatanProses || p.catatan_proses,
      },
    });
  });
}

/**
 * Admin memverifikasi kondisi unit yang baru kembali.
 * Verifikasi melepas karantina (qty_menunggu_verifikasi -> 0) sehingga
 * unit tersebut kembali tersedia untuk dipinjam.
 */
export async function verifikasiPeminjaman(id, adminId, catatanVerifikasi = null) {
  return serializable(async (tx) => {
    const p = await tx.peminjaman.findUnique({
      where: { id },
      include: { detail: true },
    });
    if (!p) throw httpError('Peminjaman tidak ditemukan', 404);
    if (!['DIPINJAM', 'SELESAI'].includes(p.status)) {
      throw httpError(`Verifikasi tidak berlaku untuk status ${p.status}`, 409);
    }

    const menunggu = p.detail.reduce(
      (sum, d) => sum + (d.qty_menunggu_verifikasi || 0),
      0
    );
    if (menunggu === 0) {
      throw httpError('Tidak ada barang yang menunggu verifikasi', 409);
    }

    await tx.peminjamanDetail.updateMany({
      where: { peminjaman_id: id, qty_menunggu_verifikasi: { gt: 0 } },
      data: { qty_menunggu_verifikasi: 0 },
    });

    return tx.peminjaman.update({
      where: { id },
      data: {
        diverifikasi_oleh: adminId,
        diverifikasi_at: new Date(),
        catatan_verifikasi: catatanVerifikasi,
      },
    });
  });
}
