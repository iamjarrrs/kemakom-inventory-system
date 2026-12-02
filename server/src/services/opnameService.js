import prisma from '../utils/prisma.js';
import { serializable } from '../utils/tx.js';
import { getOnHand, getOnHandMap, recordMutation } from './ledgerService.js';
import { isHabisPakai } from './availabilityService.js';

function httpError(message, status = 400) {
  const err = new Error(message);
  err.status = status;
  return err;
}

/**
 * Ambil daftar semua sesi hitung fisik (opname) beserta ringkasan progresnya.
 */
export async function listOpnameSesi() {
  const sessions = await prisma.opnameSesi.findMany({
    include: {
      kategori: { select: { id: true, nama: true } },
      user: { select: { id: true, nama: true } },
      detail: { select: { qty_sistem_snapshot: true, selisih: true } },
    },
    orderBy: { created_at: 'desc' },
  });

  return sessions.map((s) => {
    const total = s.detail.length;
    const dihitung = s.detail.filter((d) => d.qty_sistem_snapshot !== null).length;
    const berselisih = s.detail.filter((d) => d.selisih !== null && d.selisih !== 0).length;
    const { detail, ...rest } = s;
    return { ...rest, total_item: total, dihitung, berselisih };
  });
}

/**
 * Buat sesi hitung fisik baru berstatus DRAFT.
 * Tidak mengunci transaksi (no global lock): snapshot diambil per item saat dihitung.
 */
export async function createOpnameSesi({ judul, kategori_id = null, catatan = null, adminId }) {
  return serializable(async (tx) => {
    const barangList = await tx.barang.findMany({
      where: {
        is_active: true,
        ...(kategori_id ? { kategori_id } : {}),
      },
      select: { id: true },
    });

    if (barangList.length === 0) {
      throw httpError('Tidak ada barang aktif dalam lingkup kategori ini', 400);
    }

    return tx.opnameSesi.create({
      data: {
        judul,
        kategori_id,
        catatan,
        status: 'DRAFT',
        dibuat_oleh: adminId,
        detail: {
          create: barangList.map((b) => ({ barang_id: b.id })),
        },
      },
      include: {
        kategori: { select: { id: true, nama: true } },
      },
    });
  });
}

/**
 * Ambil detail sesi beserta grid daftar barang dan stok sistem terkini (on_hand).
 */
export async function getOpnameSesiDetail(sesiId) {
  const sesi = await prisma.opnameSesi.findUnique({
    where: { id: sesiId },
    include: {
      kategori: { select: { id: true, nama: true } },
      user: { select: { id: true, nama: true } },
      detail: {
        include: {
          barang: {
            include: { kategori: { select: { id: true, nama: true } } },
          },
        },
        orderBy: { barang: { nama: 'asc' } },
      },
    },
  });
  if (!sesi) throw httpError('Sesi hitung fisik tidak ditemukan', 404);

  const ids = sesi.detail.map((d) => d.barang_id);
  const [onHandMap, dipinjamDetails] = await Promise.all([
    getOnHandMap(ids),
    ids.length
      ? prisma.peminjamanDetail.findMany({
          where: { barang_id: { in: ids }, peminjaman: { status: 'DIPINJAM' } },
          select: {
            barang_id: true,
            qty_diserahkan: true,
            qty_kembali_baik: true,
            qty_rusak: true,
            qty_hilang: true,
          },
        })
      : [],
  ]);

  const outstandingMap = new Map();
  for (const d of dipinjamDetails) {
    const out = Math.max(0, (d.qty_diserahkan ?? 0) - (d.qty_kembali_baik + d.qty_rusak + d.qty_hilang));
    outstandingMap.set(d.barang_id, (outstandingMap.get(d.barang_id) || 0) + out);
  }

  const detail = sesi.detail.map((d) => {
    const onHand = onHandMap.get(d.barang_id) ?? 0;
    const outstanding = outstandingMap.get(d.barang_id) || 0;
    const dimiliki = isHabisPakai(d.barang.sifat_barang) ? onHand : onHand + outstanding;
    return {
      ...d,
      on_hand_sekarang: onHand,
      dimiliki,
      sedang_dipinjam: isHabisPakai(d.barang.sifat_barang) ? 0 : outstanding,
    };
  });

  return { ...sesi, detail };
}

/**
 * Simpan hasil hitung fisik satu item secara inkremental dalam 1 transaksi DB.
 * - Hitungan pertama: ambil snapshot on_hand saat ini, hitung selisih, terbitkan KOREKSI_OPNAME jika != 0.
 * - Edit hitungan: terbitkan delta (qty_fisik_baru - qty_fisik_lama) agar koreksi tetap sinkron.
 */
export async function hitungItemOpname(
  sesiId,
  barangId,
  { qty_fisik, qty_fisik_rusak = 0, alasan_selisih = null, adminId }
) {
  return serializable(async (tx) => {
    const sesi = await tx.opnameSesi.findUnique({ where: { id: sesiId } });
    if (!sesi) throw httpError('Sesi hitung fisik tidak ditemukan', 404);
    if (sesi.status !== 'DRAFT') {
      throw httpError(`Sesi sudah berstatus ${sesi.status}, tidak dapat diubah`, 409);
    }

    const detail = await tx.opnameDetail.findUnique({
      where: { opname_sesi_id_barang_id: { opname_sesi_id: sesiId, barang_id: barangId } },
      include: { barang: { select: { nama: true } } },
    });
    if (!detail) throw httpError('Barang tidak termasuk dalam sesi ini', 404);

    let snapshot = detail.qty_sistem_snapshot;
    let deltaKoreksi = 0;

    if (snapshot === null) {
      // Hitungan pertama: baca on_hand terbaru saat ini sebagai snapshot
      snapshot = await getOnHand(barangId, tx);
      deltaKoreksi = qty_fisik - snapshot;
    } else {
      // Revisi hitungan: hanya terbitkan selisih perubahan dari hitungan sebelumnya
      deltaKoreksi = qty_fisik - (detail.qty_fisik ?? 0);
    }

    const selisihAkhir = qty_fisik - snapshot;
    if (selisihAkhir !== 0 && (!alasan_selisih || !String(alasan_selisih).trim())) {
      throw httpError('Alasan selisih wajib diisi jika jumlah fisik berbeda dari sistem', 400);
    }

    if (deltaKoreksi !== 0) {
      await recordMutation(
        {
          barang_id: barangId,
          jenis: 'KOREKSI_OPNAME',
          qty_delta: deltaKoreksi,
          referensi_tipe: 'OPNAME',
          referensi_id: sesiId,
          catatan: `Hitung fisik (${sesi.judul}): ${alasan_selisih || 'Penyesuaian'}`,
          aktor_tipe: 'ADMIN',
          dibuat_oleh: adminId,
        },
        tx
      );
    }

    return tx.opnameDetail.update({
      where: { id: detail.id },
      data: {
        qty_sistem_snapshot: snapshot,
        qty_fisik,
        qty_fisik_rusak,
        selisih: selisihAkhir,
        koreksi_terakhir: selisihAkhir,
        alasan_selisih: alasan_selisih ? String(alasan_selisih).trim() : null,
        dicatat_oleh: adminId,
        dicatat_at: new Date(),
      },
    });
  });
}

/**
 * Finalisasi sesi: hanya menutup laporan menjadi SELESAI (tidak menerbitkan koreksi baru).
 */
export async function finalisasiOpnameSesi(sesiId) {
  return serializable(async (tx) => {
    const sesi = await tx.opnameSesi.findUnique({ where: { id: sesiId } });
    if (!sesi) throw httpError('Sesi tidak ditemukan', 404);
    if (sesi.status !== 'DRAFT') throw httpError(`Sesi sudah berstatus ${sesi.status}`, 409);

    return tx.opnameSesi.update({
      where: { id: sesiId },
      data: { status: 'SELESAI', selesai_at: new Date() },
    });
  });
}

/**
 * Batalkan sesi DRAFT (koreksi yang sudah tercatat tetap dipertahankan di buku mutasi).
 */
export async function batalkanOpnameSesi(sesiId, catatan = null) {
  return serializable(async (tx) => {
    const sesi = await tx.opnameSesi.findUnique({ where: { id: sesiId } });
    if (!sesi) throw httpError('Sesi tidak ditemukan', 404);
    if (sesi.status !== 'DRAFT') throw httpError(`Sesi sudah berstatus ${sesi.status}`, 409);

    return tx.opnameSesi.update({
      where: { id: sesiId },
      data: {
        status: 'DIBATALKAN',
        ...(catatan ? { catatan } : {}),
      },
    });
  });
}

/**
 * Hitung ringkasan laporan selisih dan akurasi untuk satu sesi hitung fisik.
 */
export async function getLaporanOpname(sesiId) {
  const sesi = await getOpnameSesiDetail(sesiId);
  const dihitungRows = sesi.detail.filter((d) => d.qty_sistem_snapshot !== null);
  const itemCocok = dihitungRows.filter((d) => d.selisih === 0).length;
  const itemSelisihRows = dihitungRows.filter((d) => d.selisih !== 0);

  const totalSnapshot = dihitungRows.reduce((s, d) => s + (d.qty_sistem_snapshot ?? 0), 0);
  const totalFisik = dihitungRows.reduce((s, d) => s + (d.qty_fisik ?? 0), 0);
  const totalRusak = dihitungRows.reduce((s, d) => s + (d.qty_fisik_rusak ?? 0), 0);

  const totalItem = sesi.detail.length;
  const dihitung = dihitungRows.length;

  return {
    sesi: {
      id: sesi.id,
      judul: sesi.judul,
      status: sesi.status,
      kategori: sesi.kategori?.nama || 'Semua Kategori',
      created_at: sesi.created_at,
      selesai_at: sesi.selesai_at,
    },
    ringkasan: {
      total_item: totalItem,
      dihitung,
      coverage_persen: totalItem > 0 ? Number(((dihitung / totalItem) * 100).toFixed(1)) : 0,
      item_cocok: itemCocok,
      item_selisih: itemSelisihRows.length,
      akurasi_item_persen: dihitung > 0 ? Number(((itemCocok / dihitung) * 100).toFixed(1)) : 0,
      total_snapshot: totalSnapshot,
      total_fisik: totalFisik,
      selisih_unit_net: totalFisik - totalSnapshot,
      total_rusak_ditemukan: totalRusak,
    },
    daftar_selisih: itemSelisihRows.map((d) => ({
      barang_id: d.barang_id,
      kode_barang: d.barang.kode_barang,
      nama: d.barang.nama,
      satuan: d.barang.satuan,
      qty_sistem_snapshot: d.qty_sistem_snapshot,
      qty_fisik: d.qty_fisik,
      qty_fisik_rusak: d.qty_fisik_rusak,
      selisih: d.selisih,
      alasan_selisih: d.alasan_selisih,
    })),
  };
}
