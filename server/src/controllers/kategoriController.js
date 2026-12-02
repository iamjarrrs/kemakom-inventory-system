import { z } from 'zod';
import prisma from '../utils/prisma.js';

const kategoriSchema = z.object({
  nama: z.string().trim().min(1, 'Nama kategori wajib diisi'),
  kode_prefix: z.string().trim().optional().nullable(),
  deskripsi: z.string().trim().optional().nullable(),
});

export async function listKategori(_req, res, next) {
  try {
    const data = await prisma.kategori.findMany({
      orderBy: { nama: 'asc' },
      include: { _count: { select: { barang: { where: { is_active: true } } } } },
    });
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

export async function createKategori(req, res, next) {
  try {
    const parsed = kategoriSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0].message });
    }
    const created = await prisma.kategori.create({ data: parsed.data });
    res.status(201).json({ data: created });
  } catch (err) {
    if (err.code === 'P2002') {
      return res.status(409).json({ error: 'Nama kategori sudah ada' });
    }
    next(err);
  }
}

export async function updateKategori(req, res, next) {
  try {
    const id = Number(req.params.id);
    const parsed = kategoriSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0].message });
    }
    const updated = await prisma.kategori.update({
      where: { id },
      data: parsed.data,
    });
    res.json({ data: updated });
  } catch (err) {
    if (err.code === 'P2025') return res.status(404).json({ error: 'Kategori tidak ditemukan' });
    if (err.code === 'P2002') return res.status(409).json({ error: 'Nama kategori sudah ada' });
    next(err);
  }
}

export async function deleteKategori(req, res, next) {
  try {
    const id = Number(req.params.id);
    const count = await prisma.barang.count({ where: { kategori_id: id } });
    if (count > 0) {
      return res.status(409).json({ error: 'Kategori masih digunakan oleh data barang' });
    }
    await prisma.kategori.delete({ where: { id } });
    res.json({ message: 'Kategori dihapus' });
  } catch (err) {
    if (err.code === 'P2025') return res.status(404).json({ error: 'Kategori tidak ditemukan' });
    next(err);
  }
}
