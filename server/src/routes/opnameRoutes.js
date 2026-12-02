import { Router } from 'express';
import {
  listSesi,
  createSesi,
  getSesi,
  hitungItem,
  finalisasi,
  batal,
  laporan,
} from '../controllers/opnameController.js';
import { authenticate, requireAdmin } from '../middlewares/auth.js';

const router = Router();

// Seluruh endpoint hitung fisik khusus ADMIN
router.use(authenticate, requireAdmin);

router.get('/', listSesi);
router.post('/', createSesi);
router.get('/:id', getSesi);
router.put('/:id/item/:barangId', hitungItem);
router.post('/:id/finalisasi', finalisasi);
router.post('/:id/batal', batal);
router.get('/:id/laporan', laporan);

export default router;
