import { Router } from 'express';
import multer from 'multer';
import {
  listBarang,
  getBarang,
  createBarang,
  updateBarang,
  deleteBarang,
  uploadBarangFoto,
  deleteBarangFoto,
  listBarangMutasi,
  createManualMutasi,
  getBarangKetersediaan,
  getJadwalBarangPublik,
} from '../controllers/barangController.js';
import { authenticate, requireAdmin } from '../middlewares/auth.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowed.includes(file.mimetype)) {
      const err = new Error('Format foto harus JPG, PNG, atau WebP');
      err.status = 400;
      return cb(err);
    }
    cb(null, true);
  },
});

const router = Router();

router.get('/', listBarang);
router.get('/jadwal', getJadwalBarangPublik);
router.get('/:id', getBarang);
router.get('/:id/ketersediaan', getBarangKetersediaan);
router.post('/', authenticate, requireAdmin, createBarang);
router.patch('/:id', authenticate, requireAdmin, updateBarang);
router.delete('/:id', authenticate, requireAdmin, deleteBarang);

router.post('/:id/foto', authenticate, requireAdmin, upload.single('foto'), uploadBarangFoto);
router.delete('/:id/foto', authenticate, requireAdmin, deleteBarangFoto);

router.get('/:id/mutasi', authenticate, requireAdmin, listBarangMutasi);
router.post('/:id/mutasi', authenticate, requireAdmin, createManualMutasi);

export default router;
