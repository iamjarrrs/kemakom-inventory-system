import { z } from 'zod';
import prisma from '../utils/prisma.js';
import { getOnHand, getOnHandMap, recordMutation } from '../services/ledgerService.js';
import { checkAvailability } from '../services/availabilityService.js';
import { serializable } from '../utils/tx.js';
import { startOfDayWIB, endOfDayWIB, startOfTodayWIB, endOfTodayWIB } from '../utils/dateWIB.js';
import { uploadImageBuffer, deleteImage } from '../utils/cloudinary.js';

const baseBarangSchema = z.object({
  kategori_id: z.coerce.number().int().positive('Kategori wajib dipilih'),
  kode_barang: z.string().trim().optional().nullable(),
  nama: z.string().trim().min(1, 'Nama barang / obat wajib diisi'),
  deskripsi: z.string().trim().optional().nullable(),
  catatan_lokasi: z.string().trim().optional().nullable(),
  satuan: z.string().trim().min(1).default('unit'),
  sifat_barang: z.enum(['ASET_PINJAM', 'REDUKSI', 'P3K', 'HABIS_PAKAI']).default('ASET_PINJAM'),
  stok_awal: z.coerce.number().int().min(0).default(0),
});

const createBarangSchema = baseBarangSchema.refine(
  (d) => d.sifat_barang === 'P3K' || (d.kode_barang && d.kode_barang.length > 0),
  {
    message: 'Kode barang wajib diisi',
    path: ['kode_barang'],
  }
);

const updateBarangSchema = baseBarangSchema.omit({ stok_awal: true }).partial();

const manualMutasiSchema = z.object({
  jenis: z.enum(['MASUK_BARU', 'RUSAK', 'HILANG']),
  qty: z.coerce.number().int().positive('Jumlah harus lebih dari 0'),
  catatan: z.string().trim().min(1, 'Catatan mutasi wajib diisi'),
});

export async function listBarang(req, res, next) {
  try {
    const { q, kategori_id, sifat_barang, page = '1', limit = '24' } = req.query;
    const take = Math.min(Math.max(Number(limit) || 24, 1), 100);
    const skip = (Math.max(Number(page) || 1, 1) - 1) * take;

    const where = {
      is_active: true,
      ...(kategori_id ? { kategori_id: Number(kategori_id) } : {}),
      ...(sifat_barang ? { sifat_barang: String(sifat_barang) } : {}),
      ...(q
        ? {
            OR: [
              { nama: { contains: String(q) } },
              { kode_barang: { contains: String(q) } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      prisma.barang.findMany({
        where,
        include: { kategori: { select: { id: true, nama: true, kode_prefix: true } } },
        orderBy: { nama: 'asc' },
        skip,
        take,
      }),
      prisma.barang.count({ where }),
    ]);

    const ids = items.map((b) => b.id);
    const todayStart = startOfTodayWIB();
    const todayEnd = endOfTodayWIB();

    const [availMap, activeLoans] = await Promise.all([
      checkAvailability(ids, todayStart, todayEnd),
      ids.length
        ? prisma.peminjamanDetail.findMany({
            where: {
              barang_id: { in: ids },
              peminjaman: { status: 'DIPINJAM' },
            },
            include: {
              peminjaman: { select: { tgl_kembali_rencana: true } },
            },
          })
        : [],
    ]);

    const data = items.map((b) => {
      const info = availMap.get(b.id);
      const returnDates = activeLoans
        .filter(
          (d) =>
            d.barang_id === b.id &&
            (d.qty_diserahkan ?? 0) -
              (d.qty_kembali_baik + d.qty_rusak + d.qty_hilang) >
              0
        )
        .map((d) => d.peminjaman.tgl_kembali_rencana);

      return {
        ...b,
        on_hand: info?.on_hand ?? 0,
        dimiliki: info?.owned ?? info?.on_hand ?? 0,
        tersedia_hari_ini: info?.available ?? 0,
        sedang_dipinjam: info?.booked ?? 0,
        menunggu_verifikasi: info?.quarantined ?? 0,
        estimasi_kembali:
          returnDates.length > 0
            ? returnDates.sort((a, bDate) => new Date(a) - new Date(bDate))[0]
            : null,
      };
    });

    res.json({ data, meta: { total, page: Number(page) || 1, limit: take } });
  } catch (err) {
    next(err);
  }
}

export async function getBarang(req, res, next) {
  try {
    const id = Number(req.params.id);
    const barang = await prisma.barang.findFirst({
      where: { id, is_active: true },
      include: { kategori: { select: { id: true, nama: true, kode_prefix: true } } },
    });
    if (!barang) return res.status(404).json({ error: 'Barang tidak ditemukan' });

    const on_hand = await getOnHand(id);
    res.json({ data: { ...barang, on_hand } });
  } catch (err) {
    next(err);
  }
}

export async function createBarang(req, res, next) {
  try {
    const parsed = createBarangSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0].message });
    }

    const { stok_awal, ...rest } = parsed.data;
    const kode_barang =
      rest.kode_barang && rest.kode_barang.length > 0
        ? rest.kode_barang
        : `P3K-${Date.now().toString().slice(-6)}`;

    const created = await serializable(async (tx) => {
      const barang = await tx.barang.create({
        data: { ...rest, kode_barang },
        include: { kategori: { select: { id: true, nama: true } } },
      });

      if (stok_awal > 0) {
        await recordMutation(
          {
            barang_id: barang.id,
            jenis: 'SALDO_AWAL',
            qty_delta: stok_awal,
            referensi_tipe: 'MANUAL',
            catatan: 'Saldo awal saat input barang',
            aktor_tipe: 'ADMIN',
            aktor_nama: req.user.nama || null,
            dibuat_oleh: req.user.id,
          },
          tx
        );
      }

      return { ...barang, on_hand: stok_awal };
    });

    res.status(201).json({ data: created });
  } catch (err) {
    if (err.code === 'P2002') return res.status(409).json({ error: 'Kode barang sudah digunakan' });
    if (err.code === 'P2003') return res.status(400).json({ error: 'Kategori tidak ditemukan' });
    next(err);
  }
}

export async function updateBarang(req, res, next) {
  try {
    const id = Number(req.params.id);
    const parsed = updateBarangSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0].message });
    }

    const updated = await prisma.barang.update({
      where: { id },
      data: parsed.data,
      include: { kategori: { select: { id: true, nama: true } } },
    });
    const on_hand = await getOnHand(id);
    res.json({ data: { ...updated, on_hand } });
  } catch (err) {
    if (err.code === 'P2025') return res.status(404).json({ error: 'Barang tidak ditemukan' });
    if (err.code === 'P2002') return res.status(409).json({ error: 'Kode barang sudah digunakan' });
    next(err);
  }
}

export async function deleteBarang(req, res, next) {
  try {
    const id = Number(req.params.id);
    await prisma.barang.update({
      where: { id },
      data: { is_active: false },
    });
    res.json({ message: 'Barang dinonaktifkan (soft delete)' });
  } catch (err) {
    if (err.code === 'P2025') return res.status(404).json({ error: 'Barang tidak ditemukan' });
    next(err);
  }
}

export async function uploadBarangFoto(req, res, next) {
  try {
    const id = Number(req.params.id);
    if (!req.file) {
      return res.status(400).json({ error: 'File foto wajib diunggah' });
    }

    const barang = await prisma.barang.findFirst({ where: { id, is_active: true } });
    if (!barang) return res.status(404).json({ error: 'Barang tidak ditemukan' });

    const uploaded = await uploadImageBuffer(req.file.buffer, 'inventaris-bem/barang');

    if (barang.foto_public_id) {
      await deleteImage(barang.foto_public_id).catch(() => {});
    }

    await prisma.barang.update({
      where: { id },
      data: { foto_url: uploaded.url, foto_public_id: uploaded.public_id },
    });

    res.json({ data: uploaded });
  } catch (err) {
    next(err);
  }
}

export async function deleteBarangFoto(req, res, next) {
  try {
    const id = Number(req.params.id);
    const barang = await prisma.barang.findUnique({ where: { id } });
    if (!barang) return res.status(404).json({ error: 'Barang tidak ditemukan' });

    if (barang.foto_public_id) {
      await deleteImage(barang.foto_public_id);
    }

    await prisma.barang.update({
      where: { id },
      data: { foto_url: null, foto_public_id: null },
    });

    res.json({ message: 'Foto barang dihapus' });
  } catch (err) {
    next(err);
  }
}

export async function listBarangMutasi(req, res, next) {
  try {
    const id = Number(req.params.id);
    const data = await prisma.mutasiStok.findMany({
      where: { barang_id: id },
      include: { user: { select: { id: true, nama: true } } },
      orderBy: { created_at: 'desc' },
    });
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

export async function createManualMutasi(req, res, next) {
  try {
    const id = Number(req.params.id);
    const parsed = manualMutasiSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0].message });
    }

    const { jenis, qty, catatan } = parsed.data;
    const delta = jenis === 'MASUK_BARU' ? qty : -qty;

    const result = await serializable(async (tx) => {
      const barang = await tx.barang.findFirst({ where: { id, is_active: true } });
      if (!barang) {
        const err = new Error('Barang tidak ditemukan');
        err.status = 404;
        throw err;
      }

      const currentOnHand = await getOnHand(id, tx);
      if (currentOnHand + delta < 0) {
        const err = new Error(`Stok tidak mencukupi (on_hand saat ini: ${currentOnHand})`);
        err.status = 422;
        throw err;
      }

      const mutasi = await recordMutation(
        {
          barang_id: id,
          jenis,
          qty_delta: delta,
          referensi_tipe: 'MANUAL',
          catatan,
          aktor_tipe: 'ADMIN',
          aktor_nama: req.user.nama || null,
          dibuat_oleh: req.user.id,
        },
        tx
      );

      return { mutasi, on_hand: currentOnHand + delta };
    });

    res.status(201).json({ data: result });
  } catch (err) {
    next(err);
  }
}

export async function getBarangKetersediaan(req, res, next) {
  try {
    const id = Number(req.params.id);
    const { mulai, selesai } = req.query;
    if (!mulai || !selesai) {
      return res.status(400).json({ error: 'Parameter mulai dan selesai (YYYY-MM-DD) wajib diisi' });
    }
    const startWIB = startOfDayWIB(String(mulai));
    const endWIB = endOfDayWIB(String(selesai));
    if (Number.isNaN(startWIB.getTime()) || Number.isNaN(endWIB.getTime()) || endWIB < startWIB) {
      return res.status(400).json({ error: 'Rentang tanggal tidak valid' });
    }

    const map = await checkAvailability([id], startWIB, endWIB);
    const info = map.get(id);
    if (!info) return res.status(404).json({ error: 'Barang tidak ditemukan' });

    res.json({
      data: {
        barang_id: id,
        on_hand: info.on_hand,
        outstanding: info.outstanding,
        owned: info.owned,
        booked: info.booked,
        quarantined: info.quarantined ?? 0,
        available: info.available,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function getJadwalBarangPublik(req, res, next) {
  try {
    const q = String(req.query.q || '').trim();
    if (!q) {
      return res.json({ data: [] });
    }

    const items = await prisma.barang.findMany({
      where: {
        is_active: true,
        OR: [{ nama: { contains: q } }, { kode_barang: { contains: q } }],
      },
      select: {
        id: true,
        kode_barang: true,
        nama: true,
        satuan: true,
        sifat_barang: true,
        peminjaman_detail: {
          where: {
            peminjaman: { status: { in: ['DISETUJUI', 'DIPINJAM'] } },
          },
          select: {
            qty_diminta: true,
            qty_diserahkan: true,
            qty_kembali_baik: true,
            qty_rusak: true,
            qty_hilang: true,
            peminjaman: {
              select: {
                kegiatan: true,
                tgl_pinjam_rencana: true,
                tgl_kembali_rencana: true,
                status: true,
              },
            },
          },
        },
      },
      take: 20,
    });

    const onHandMap = await getOnHandMap(items.map((i) => i.id));

    const data = items.map((b) => ({
      id: b.id,
      kode_barang: b.kode_barang,
      nama: b.nama,
      satuan: b.satuan,
      on_hand: onHandMap.get(b.id) ?? 0,
      jadwal: b.peminjaman_detail.map((d) => ({
        kegiatan: d.peminjaman.kegiatan,
        tgl_pinjam_rencana: d.peminjaman.tgl_pinjam_rencana,
        tgl_kembali_rencana: d.peminjaman.tgl_kembali_rencana,
        status: d.peminjaman.status,
        qty:
          d.peminjaman.status === 'DIPINJAM'
            ? Math.max(0, (d.qty_diserahkan ?? 0) - (d.qty_kembali_baik + d.qty_rusak + d.qty_hilang))
            : d.qty_diminta,
      })),
    }));

    res.json({ data });
  } catch (err) {
    next(err);
  }
}
