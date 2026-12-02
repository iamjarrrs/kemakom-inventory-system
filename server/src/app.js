import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import prisma from './utils/prisma.js';
import authRoutes from './routes/authRoutes.js';
import kategoriRoutes from './routes/kategoriRoutes.js';
import barangRoutes from './routes/barangRoutes.js';
import peminjamanRoutes from './routes/peminjamanRoutes.js';
import opnameRoutes from './routes/opnameRoutes.js';
import laporanRoutes from './routes/laporanRoutes.js';

const app = express();
const PORT = process.env.PORT || 5000;

// Konfigurasi CORS agar frontend React (Vite) boleh mengakses API backend
const allowedOrigins = (process.env.FRONTEND_ORIGIN || 'http://localhost:5173')
  .split(',')
  .map((s) => s.trim());

app.use(
  cors({
    origin(origin, callback) {
      if (!origin) return callback(null, true);
      if (
        allowedOrigins.includes(origin) ||
        /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin)
      ) {
        return callback(null, true);
      }
      return callback(new Error('Ditolak oleh CORS'));
    },
    credentials: true,
  })
);

// Parser body JSON untuk komunikasi REST API antar layer
app.use(express.json());

// Endpoint dasar untuk cek status server & koneksi database MySQL
app.get('/', (_req, res) => {
  res.json({ message: 'Inventaris BEM API berjalan', health: '/api/health' });
});

app.get('/api/health', async (_req, res, next) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: 'ok', database: 'connected' });
  } catch (err) {
    next(err);
  }
});

// Daftarkan seluruh route API (Business Logic Layer)
app.use('/api/auth', authRoutes);
app.use('/api/kategori', kategoriRoutes);
app.use('/api/barang', barangRoutes);
app.use('/api/peminjaman', peminjamanRoutes);
app.use('/api/opname', opnameRoutes);
app.use('/api/laporan', laporanRoutes);

// Global error handler agar semua error dikembalikan dalam format JSON
app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(err.status || 500).json({
    error: err.message || 'Internal server error',
  });
});

app.listen(PORT, () => {
  console.log(`Server berjalan di http://localhost:${PORT}`);
});
