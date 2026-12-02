import { z } from 'zod';
import prisma from '../utils/prisma.js';
import {
  createPeminjaman,
  getPeminjamanByKodeAndPin,
  approvePeminjaman,
  rejectPeminjaman,
  cancelPeminjaman,
  serahTerimaPeminjaman,
  kembalikanPeminjaman,
  verifikasiPeminjaman,
} from '../services/loanService.js';
import { uploadImageBuffer } from '../utils/cloudinary.js';
import { isOverdue } from '../utils/dateWIB.js';

// Hanya token dengan role ADMIN yang dianggap admin pada route self-service.
// Token role lain (mis. akun lama KETUA) diperlakukan sebagai guest dan wajib PIN.
function adminIdFrom(req) {
  return req.user?.role === 'ADMIN' ? req.user.id : null;
}

const createSchema = z.object({
  nama_peminjam: z.string().trim().min(1, 'Nama peminjam wajib diisi'),
  nim_peminjam: z.string().trim().min(1, 'NIM wajib diisi'),
  no_wa_peminjam: z.string().trim().min(6, 'No. WhatsApp wajib diisi'),
  kegiatan: z.string().trim().min(1, 'Nama kegiatan wajib diisi'),
  tgl_pinjam_rencana: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal YYYY-MM-DD'),
  tgl_kembali_rencana: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal YYYY-MM-DD'),
  catatan_peminjam: z.string().trim().optional().nullable(),
  items: z
    .array(
      z.object({
        barang_id: z.coerce.number().int().positive(),
        qty_diminta: z.coerce.number().int().positive(),
      })
    )
    .min(1, 'Pilih minimal 1 barang'),
});

export async function ajukan(req, res, next) {
  try {
    const parsed = createSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0].message });
    }
    const created = await createPeminjaman(parsed.data);
    res.status(201).json({ data: created });
  } catch (err) {
    next(err);
  }
}

export async function lacak(req, res, next) {
  try {
    const { kode_pinjam, pin_akses } = req.body;
    if (!kode_pinjam || !pin_akses) {
      return res.status(400).json({ error: 'Kode pinjam dan PIN wajib diisi' });
    }
    const data = await getPeminjamanByKodeAndPin(String(kode_pinjam).trim(), String(pin_akses).trim());
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

export async function listAdmin(req, res, next) {
  try {
    const { status, perlu_verifikasi } = req.query;
    const where = {
      ...(status ? { status: String(status) } : {}),
      ...(perlu_verifikasi === 'true'
        ? { detail: { some: { qty_menunggu_verifikasi: { gt: 0 } } } }
        : {}),
    };

    const rows = await prisma.peminjaman.findMany({
      where,
      include: {
        detail: {
          include: {
            barang: { select: { id: true, kode_barang: true, nama: true, satuan: true, sifat_barang: true } },
          },
        },
      },
      orderBy: { created_at: 'desc' },
    });

    const data = rows.map((r) => ({
      ...r,
      terlambat: isOverdue(r.tgl_kembali_rencana, r.status),
    }));
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

export async function approve(req, res, next) {
  try {
    const id = Number(req.params.id);
    const updated = await approvePeminjaman(id, req.user.id, req.body?.catatan_proses || null);
    res.json({ data: updated });
  } catch (err) {
    next(err);
  }
}

export async function reject(req, res, next) {
  try {
    const id = Number(req.params.id);
    const catatan = req.body?.catatan_proses;
    if (!catatan || !String(catatan).trim()) {
      return res.status(400).json({ error: 'Alasan penolakan wajib diisi' });
    }
    const updated = await rejectPeminjaman(id, req.user.id, String(catatan).trim());
    res.json({ data: updated });
  } catch (err) {
    next(err);
  }
}

export async function cancel(req, res, next) {
  try {
    const updated = await cancelPeminjaman(req.params.kode, {
      adminId: adminIdFrom(req),
      pinAkses: req.body?.pin_akses || null,
    });
    res.json({ data: updated });
  } catch (err) {
    next(err);
  }
}

export async function serahTerima(req, res, next) {
  try {
    const itemsRaw = typeof req.body.items === 'string' ? JSON.parse(req.body.items) : req.body.items;
    let fotoUrl = req.body.foto_serah_url || null;

    if (req.file) {
      const uploaded = await uploadImageBuffer(req.file.buffer, 'inventaris-bem/bukti');
      fotoUrl = uploaded.url;
    }

    const updated = await serahTerimaPeminjaman(req.params.kode, {
      adminId: adminIdFrom(req),
      pinAkses: req.body?.pin_akses || null,
      items: itemsRaw || [],
      fotoSerahUrl: fotoUrl,
      catatanProses: req.body?.catatan_proses || null,
    });
    res.json({ data: updated });
  } catch (err) {
    next(err);
  }
}

export async function kembali(req, res, next) {
  try {
    const itemsRaw = typeof req.body.items === 'string' ? JSON.parse(req.body.items) : req.body.items;
    if (!Array.isArray(itemsRaw) || itemsRaw.length === 0) {
      return res.status(400).json({ error: 'Detail pengembalian wajib diisi' });
    }

    let fotoUrl = req.body.foto_kembali_url || null;
    if (req.file) {
      const uploaded = await uploadImageBuffer(req.file.buffer, 'inventaris-bem/bukti');
      fotoUrl = uploaded.url;
    }

    const updated = await kembalikanPeminjaman(req.params.kode, {
      adminId: adminIdFrom(req),
      pinAkses: req.body?.pin_akses || null,
      items: itemsRaw,
      fotoKembaliUrl: fotoUrl,
      catatanProses: req.body?.catatan_proses || null,
    });
    res.json({ data: updated });
  } catch (err) {
    next(err);
  }
}

export async function verifikasi(req, res, next) {
  try {
    const id = Number(req.params.id);
    const updated = await verifikasiPeminjaman(
      id,
      req.user.id,
      req.body?.catatan_verifikasi || null
    );
    res.json({ data: updated });
  } catch (err) {
    next(err);
  }
}
