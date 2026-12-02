import prisma from '../utils/prisma.js';
import { getLaporanOpname } from '../services/opnameService.js';

function toCsv(rows) {
  return rows
    .map((r) =>
      r
        .map((c) => {
          const s = c == null ? '' : String(c);
          return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
        })
        .join(',')
    )
    .join('\n');
}

export async function ringkasan(_req, res, next) {
  try {
    const now = new Date();
    const [totalBarang, kategoriCount, peminjaman, pendingUnitsAgg, lastOpname, mutasiCount] =
      await Promise.all([
        prisma.barang.count({ where: { is_active: true } }),
        prisma.kategori.count(),
        prisma.peminjaman.findMany({
          select: {
            id: true,
            status: true,
            tgl_kembali_rencana: true,
            diverifikasi_at: true,
            detail: { select: { qty_menunggu_verifikasi: true } },
          },
        }),
        prisma.peminjamanDetail.aggregate({ _sum: { qty_menunggu_verifikasi: true } }),
        prisma.opnameSesi.findFirst({
          orderBy: { created_at: 'desc' },
          include: { detail: { select: { qty_sistem_snapshot: true, selisih: true } } },
        }),
        prisma.mutasiStok.count(),
      ]);

    const statusCount = peminjaman.reduce((acc, p) => {
      acc[p.status] = (acc[p.status] || 0) + 1;
      return acc;
    }, {});

    const overdue = peminjaman.filter(
      (p) => p.status === 'DIPINJAM' && new Date(p.tgl_kembali_rencana) < now
    ).length;

    const loansPendingVerif = peminjaman.filter((p) =>
      p.detail.some((d) => (d.qty_menunggu_verifikasi || 0) > 0)
    ).length;

    const returnedOrDone = peminjaman.filter((p) => ['DIPINJAM', 'SELESAI'].includes(p.status)).length;
    const verifiedLoans = peminjaman.filter((p) => p.diverifikasi_at).length;

    let opnameRingkas = null;
    if (lastOpname) {
      const dihitung = lastOpname.detail.filter((d) => d.qty_sistem_snapshot !== null);
      const cocok = dihitung.filter((d) => d.selisih === 0).length;
      const selisih = dihitung.filter((d) => d.selisih !== 0).length;
      opnameRingkas = {
        id: lastOpname.id,
        judul: lastOpname.judul,
        status: lastOpname.status,
        total_item: lastOpname.detail.length,
        dihitung: dihitung.length,
        cocok,
        selisih,
        akurasi_item_persen: dihitung.length ? Number(((cocok / dihitung.length) * 100).toFixed(1)) : 0,
        coverage_persen: lastOpname.detail.length
          ? Number(((dihitung.length / lastOpname.detail.length) * 100).toFixed(1))
          : 0,
      };
    }

    res.json({
      data: {
        total_barang: totalBarang,
        total_kategori: kategoriCount,
        total_mutasi: mutasiCount,
        status_peminjaman: statusCount,
        overdue,
        menunggu_verifikasi_loan: loansPendingVerif,
        menunggu_verifikasi_unit: pendingUnitsAgg._sum.qty_menunggu_verifikasi || 0,
        rasio_terverifikasi_persen: returnedOrDone
          ? Number(((verifiedLoans / returnedOrDone) * 100).toFixed(1))
          : 0,
        opname_terakhir: opnameRingkas,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function exportMutasiCsv(_req, res, next) {
  try {
    const rows = await prisma.mutasiStok.findMany({
      include: {
        barang: { select: { kode_barang: true, nama: true } },
        user: { select: { nama: true } },
      },
      orderBy: { created_at: 'desc' },
      take: 5000,
    });

    const csv = toCsv([
      ['Waktu', 'Kode Barang', 'Nama Barang', 'Jenis', 'Qty Delta', 'Ref Tipe', 'Ref ID', 'Aktor Tipe', 'Aktor Nama', 'Akun Pencatat', 'Catatan'],
      ...rows.map((r) => [
        r.created_at.toISOString(),
        r.barang?.kode_barang || '',
        r.barang?.nama || '',
        r.jenis,
        r.qty_delta,
        r.referensi_tipe,
        r.referensi_id ?? '',
        r.aktor_tipe || '',
        r.aktor_nama || '',
        r.user?.nama || '',
        r.catatan || '',
      ]),
    ]);

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="mutasi-stok.csv"');
    res.send('\ufeff' + csv);
  } catch (err) {
    next(err);
  }
}

export async function exportOpnameCsv(req, res, next) {
  try {
    const id = Number(req.params.id);
    const [laporan, sesi] = await Promise.all([
      getLaporanOpname(id),
      (await import('../services/opnameService.js')).getOpnameSesiDetail(id),
    ]);

    const csv = toCsv([
      ['Sesi', laporan.sesi.judul],
      ['Status', laporan.sesi.status],
      ['Kategori', laporan.sesi.kategori],
      [],
      ['Total Item', laporan.ringkasan.total_item],
      ['Dihitung', laporan.ringkasan.dihitung],
      ['Coverage %', laporan.ringkasan.coverage_persen],
      ['Akurasi Item %', laporan.ringkasan.akurasi_item_persen],
      ['Item Selisih', laporan.ringkasan.item_selisih],
      ['Selisih Unit Net', laporan.ringkasan.selisih_unit_net],
      [],
      ['Kode Barang', 'Nama Barang', 'Satuan', 'Dimiliki', 'Stok Sekre Terkini', 'Status Hitung', 'Snapshot Sistem', 'Fisik', 'Selisih', 'Rusak Ditemukan', 'Alasan'],
      ...sesi.detail.map((d) => {
        const sudah = d.qty_sistem_snapshot !== null;
        return [
          d.barang?.kode_barang || '',
          d.barang?.nama || '',
          d.barang?.satuan || '',
          d.dimiliki ?? '',
          d.on_hand_sekarang ?? '',
          sudah ? 'Sudah dihitung' : 'Belum dihitung',
          sudah ? d.qty_sistem_snapshot : '',
          sudah ? d.qty_fisik : '',
          sudah ? d.selisih : '',
          sudah ? d.qty_fisik_rusak : '',
          d.alasan_selisih || '',
        ];
      }),
    ]);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="opname-${laporan.sesi.id}-detail.csv"`);
    res.send('\ufeff' + csv);
  } catch (err) {
    next(err);
  }
}
