import { Router } from 'express';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import {
  ajukan,
  lacak,
  listAdmin,
  approve,
  reject,
  cancel,
  serahTerima,
  kembali,
  verifikasi,
} from '../controllers/peminjamanController.js';
import { authenticate, requireAdmin } from '../middlewares/auth.js';
import { rateLimit } from '../middlewares/rateLimit.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

// Middleware opsional: isi req.user hanya jika Bearer token valid DAN role ADMIN.
// Token non-admin diperlakukan sebagai guest sehingga wajib PIN pada jalur self-service.
function optionalAuth(req, _res, next) {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    try {
      const payload = jwt.verify(header.slice(7), process.env.JWT_SECRET);
      if (payload.role === 'ADMIN') req.user = payload;
    } catch {
      // Abaikan token invalid untuk jalur PIN
    }
  }
  next();
}

const router = Router();

const createLimiter = rateLimit({ windowMs: 60_000, max: 10 });
const pinLimiter = rateLimit({ windowMs: 60_000, max: 30 });

router.post('/', createLimiter, ajukan);
router.post('/lacak', pinLimiter, lacak);
router.get('/', authenticate, requireAdmin, listAdmin);

router.patch('/:id/approve', authenticate, requireAdmin, approve);
router.patch('/:id/reject', authenticate, requireAdmin, reject);
router.patch('/:id/verifikasi', authenticate, requireAdmin, verifikasi);

router.patch('/:kode/cancel', pinLimiter, optionalAuth, cancel);
router.post('/:kode/serah-terima', pinLimiter, optionalAuth, upload.single('foto'), serahTerima);
router.post('/:kode/kembali', pinLimiter, optionalAuth, upload.single('foto'), kembali);

export default router;
