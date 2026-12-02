import { Router } from 'express';
import { login, me } from '../controllers/authController.js';
import { authenticate } from '../middlewares/auth.js';
import { rateLimit } from '../middlewares/rateLimit.js';

const router = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60_000,
  max: 20,
  message: 'Terlalu banyak percobaan login. Coba lagi dalam 15 menit.',
});

router.post('/login', loginLimiter, login);
router.get('/me', authenticate, me);

export default router;
