import { z } from 'zod';
import {
  listOpnameSesi,
  createOpnameSesi,
  getOpnameSesiDetail,
  hitungItemOpname,
  finalisasiOpnameSesi,
  batalkanOpnameSesi,
  getLaporanOpname,
} from '../services/opnameService.js';

const createSesiSchema = z.object({
  judul: z.string().trim().min(1, 'Judul sesi hitung fisik wajib diisi'),
  kategori_id: z.coerce.number().int().positive().optional().nullable(),
  catatan: z.string().trim().optional().nullable(),
});

const hitungItemSchema = z.object({
  qty_fisik: z.coerce.number().int().min(0, 'Jumlah fisik tidak boleh negatif'),
  qty_fisik_rusak: z.coerce.number().int().min(0).default(0),
  alasan_selisih: z.string().trim().optional().nullable(),
});

export async function listSesi(_req, res, next) {
  try {
    const data = await listOpnameSesi();
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

export async function createSesi(req, res, next) {
  try {
    const parsed = createSesiSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0].message });
    }
    const created = await createOpnameSesi({
      ...parsed.data,
      kategori_id: parsed.data.kategori_id || null,
      adminId: req.user.id,
    });
    res.status(201).json({ data: created });
  } catch (err) {
    next(err);
  }
}

export async function getSesi(req, res, next) {
  try {
    const data = await getOpnameSesiDetail(Number(req.params.id));
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

export async function hitungItem(req, res, next) {
  try {
    const parsed = hitungItemSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0].message });
    }
    const updated = await hitungItemOpname(
      Number(req.params.id),
      Number(req.params.barangId),
      { ...parsed.data, adminId: req.user.id }
    );
    res.json({ data: updated });
  } catch (err) {
    next(err);
  }
}

export async function finalisasi(req, res, next) {
  try {
    const updated = await finalisasiOpnameSesi(Number(req.params.id));
    res.json({ data: updated });
  } catch (err) {
    next(err);
  }
}

export async function batal(req, res, next) {
  try {
    const updated = await batalkanOpnameSesi(
      Number(req.params.id),
      req.body?.catatan || null
    );
    res.json({ data: updated });
  } catch (err) {
    next(err);
  }
}

export async function laporan(req, res, next) {
  try {
    const data = await getLaporanOpname(Number(req.params.id));
    res.json({ data });
  } catch (err) {
    next(err);
  }
}
