import prisma from './prisma.js';

const RETRYABLE_CODES = new Set(['P2034']);

function isRetryable(err) {
  return (
    RETRYABLE_CODES.has(err?.code) ||
    /deadlock|write conflict|lock wait timeout/i.test(err?.message || '')
  );
}

/**
 * Jalankan transaksi dengan isolation Serializable dan retry singkat untuk
 * deadlock/write conflict. Ini mencegah double-submit dan race condition
 * pada operasi stok (serah terima, pengembalian, hitung fisik).
 */
export async function serializable(fn, { retries = 3 } = {}) {
  let lastError;

  for (let attempt = 0; attempt < retries; attempt += 1) {
    try {
      return await prisma.$transaction(fn, {
        isolationLevel: 'Serializable',
        maxWait: 5000,
        timeout: 15000,
      });
    } catch (err) {
      lastError = err;
      if (!isRetryable(err) || attempt === retries - 1) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 40 * (attempt + 1)));
    }
  }

  throw lastError;
}
