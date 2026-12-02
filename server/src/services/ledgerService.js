import prisma from '../utils/prisma.js';

export const JENIS_MUTASI = [
  'SALDO_AWAL',
  'MASUK_BARU',
  'KELUAR_PINJAM',
  'KELUAR_PAKAI',
  'MASUK_KEMBALI',
  'RUSAK',
  'HILANG',
  'KOREKSI_OPNAME',
];

export const REFERENSI_TIPE = ['PEMINJAMAN', 'OPNAME', 'MANUAL', 'IMPORT'];
export const AKTOR_TIPE = ['ADMIN', 'PEMINJAM', 'SISTEM'];

/**
 * Hitung on_hand untuk satu barang dari agregasi ledger mutasi_stok.
 */
export async function getOnHand(barangId, tx = prisma) {
  const agg = await tx.mutasiStok.aggregate({
    where: { barang_id: barangId },
    _sum: { qty_delta: true },
  });
  return agg._sum.qty_delta ?? 0;
}

/**
 * Hitung on_hand untuk banyak barang sekaligus (hindari N+1 query).
 */
export async function getOnHandMap(barangIds, tx = prisma) {
  if (!barangIds.length) return new Map();
  const rows = await tx.mutasiStok.groupBy({
    by: ['barang_id'],
    where: { barang_id: { in: barangIds } },
    _sum: { qty_delta: true },
  });
  const map = new Map();
  for (const r of rows) {
    map.set(r.barang_id, r._sum.qty_delta ?? 0);
  }
  return map;
}

/**
 * Catat baris baru di mutasi_stok (append-only).
 */
export async function recordMutation(
  {
    barang_id,
    jenis,
    qty_delta,
    referensi_tipe,
    referensi_id = null,
    catatan = null,
    aktor_tipe = 'ADMIN',
    aktor_nama = null,
    dibuat_oleh,
  },
  tx = prisma
) {
  if (!JENIS_MUTASI.includes(jenis)) {
    const err = new Error(`Jenis mutasi tidak valid: ${jenis}`);
    err.status = 400;
    throw err;
  }
  if (!REFERENSI_TIPE.includes(referensi_tipe)) {
    const err = new Error(`Referensi tipe tidak valid: ${referensi_tipe}`);
    err.status = 400;
    throw err;
  }
  if (!AKTOR_TIPE.includes(aktor_tipe)) {
    const err = new Error(`Aktor tipe tidak valid: ${aktor_tipe}`);
    err.status = 400;
    throw err;
  }
  if (!Number.isInteger(qty_delta) || qty_delta === 0) {
    const err = new Error('qty_delta harus bilangan bulat bukan nol');
    err.status = 400;
    throw err;
  }

  return tx.mutasiStok.create({
    data: {
      barang_id,
      jenis,
      qty_delta,
      referensi_tipe,
      referensi_id,
      catatan,
      aktor_tipe,
      aktor_nama,
      dibuat_oleh,
    },
  });
}
