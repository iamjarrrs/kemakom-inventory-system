import { Router } from 'express';
import {
  listKategori,
  createKategori,
  updateKategori,
  deleteKategori,
} from '../controllers/kategoriController.js';
import { authenticate, requireAdmin } from '../middlewares/auth.js';

const router = Router();

router.get('/', listKategori);
router.post('/', authenticate, requireAdmin, createKategori);
router.patch('/:id', authenticate, requireAdmin, updateKategori);
router.delete('/:id', authenticate, requireAdmin, deleteKategori);

export default router;
