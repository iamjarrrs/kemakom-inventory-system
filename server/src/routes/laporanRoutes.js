import { Router } from 'express';
import { authenticate, requireAdmin } from '../middlewares/auth.js';
import { ringkasan, exportMutasiCsv, exportOpnameCsv } from '../controllers/laporanController.js';

const router = Router();
router.use(authenticate, requireAdmin);
router.get('/ringkasan', ringkasan);
router.get('/mutasi.csv', exportMutasiCsv);
router.get('/opname/:id/selisih.csv', exportOpnameCsv);

export default router;
