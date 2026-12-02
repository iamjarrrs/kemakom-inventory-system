import prisma from '../utils/prisma.js';
import { getOnHandMap } from './ledgerService.js';
import { endOfTodayWIB } from '../utils/dateWIB.js';

// Barang reduksi & P3K bersifat habis pakai (tidak wajib kembali 100%)
export function isHabisPakai(sifat) {
  return sifat === 'REDUKSI' || sifat === 'P3K' || sifat === 'HABIS_PAKAI';
}

// Mengecek apakah dua rentang tanggal [startA..endA] dan [startB..endB] saling beririsan
function isOverlap(startA, endA, startB, endB) {
  return startA <= endB && endA >= startB;
}

/**
 * Hitung ketersediaan untuk daftar barang pada rentang [startWIB, endWIB].
 * Memperhitungkan:
 * 1. Stok fisik di sekre (on_hand dari buku mutasi)
 * 2. Pengajuan DISETUJUI yang tanggalnya beririsan (overlap)
 * 3. Barang DIPINJAM yang sedang keluar (termasuk yang terlambat / overdue)
 * 4. Barang SELESAI yang baru dikembalikan tetapi belum diverifikasi admin
 */
export async function checkAvailability(barangIds, startWIB, endWIB, tx = prisma) {
  if (!barangIds.length) return new Map();

  const [barangList, onHandMap, activeDetails] = await Promise.all([
    tx.barang.findMany({
      where: { id: { in: barangIds }, is_active: true },
    }),
    getOnHandMap(barangIds, tx),
    tx.peminjamanDetail.findMany({
      where: {
        barang_id: { in: barangIds },
        OR: [
          // Unit yang sudah kembali tetapi belum diverifikasi selalu dihitung,
          // walaupun peminjamannya sudah SELESAI.
          { qty_menunggu_verifikasi: { gt: 0 } },
          { peminjaman: { status: { in: ['DISETUJUI', 'DIPINJAM'] } } },
        ],
      },
      include: {
        peminjaman: {
          select: {
            id: true,
            status: true,
            tgl_pinjam_rencana: true,
            tgl_kembali_rencana: true,
            tgl_serah_terima: true,
            diverifikasi_at: true,
          },
        },
      },
    }),
  ]);

  const todayEnd = endOfTodayWIB();
  const result = new Map();

  for (const barang of barangList) {
    const onHand = onHandMap.get(barang.id) ?? 0;
    const details = activeDetails.filter((d) => d.barang_id === barang.id);
    const quarantined = details.reduce(
      (sum, d) => sum + (d.qty_menunggu_verifikasi || 0),
      0
    );

    if (isHabisPakai(barang.sifat_barang)) {
      const pending = details
        .filter((d) => d.peminjaman.status === 'DISETUJUI')
        .reduce((sum, d) => sum + d.qty_diminta, 0);
      const available = Math.max(0, onHand - pending - quarantined);

      result.set(barang.id, {
        barang,
        on_hand: onHand,
        outstanding: 0,
        owned: onHand,
        booked: pending,
        quarantined,
        available,
      });
      continue;
    }

    let outstandingTotal = 0;
    let bookedOverlap = 0;

    for (const d of details) {
      const p = d.peminjaman;
      if (p.status === 'DISETUJUI') {
        if (isOverlap(p.tgl_pinjam_rencana, p.tgl_kembali_rencana, startWIB, endWIB)) {
          bookedOverlap += d.qty_diminta;
        }
      } else if (p.status === 'DIPINJAM') {
        const out =
          (d.qty_diserahkan ?? 0) -
          (d.qty_kembali_baik + d.qty_rusak + d.qty_hilang);
        if (out > 0) {
          outstandingTotal += out;
          // Barang yang sudah diserahkan sedang keluar sejak tanggal aktual
          // serah terima (bisa lebih awal dari rencana). Overdue diperpanjang
          // sampai hari ini agar tidak terlihat tersedia.
          const effectiveStart = p.tgl_serah_terima || p.tgl_pinjam_rencana;
          const effectiveEnd =
            p.tgl_kembali_rencana < todayEnd ? todayEnd : p.tgl_kembali_rencana;
          if (isOverlap(effectiveStart, effectiveEnd, startWIB, endWIB)) {
            bookedOverlap += out;
          }
        }
      }
    }

    const owned = onHand + outstandingTotal;
    const available = Math.max(0, owned - bookedOverlap - quarantined);

    result.set(barang.id, {
      barang,
      on_hand: onHand,
      outstanding: outstandingTotal,
      owned,
      booked: bookedOverlap,
      quarantined,
      available,
    });
  }

  return result;
}
