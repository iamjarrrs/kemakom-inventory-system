const buckets = new Map();
let lastSweep = 0;

function sweep(now) {
  if (now - lastSweep < 60_000) return;
  lastSweep = now;
  for (const [key, bucket] of buckets) {
    if (bucket.reset <= now) buckets.delete(key);
  }
}

/**
 * Rate limiter in-memory sederhana per IP + method + path.
 * Cukup untuk deployment satu instance; untuk multi-instance pakai Redis.
 */
export function rateLimit({
  windowMs = 60_000,
  max = 30,
  message = 'Terlalu banyak permintaan. Coba lagi nanti.',
} = {}) {
  return (req, res, next) => {
    const now = Date.now();
    sweep(now);

    const key = `${req.ip}|${req.method}|${req.baseUrl}${req.path}`;
    let bucket = buckets.get(key);

    if (!bucket || bucket.reset <= now) {
      bucket = { count: 0, reset: now + windowMs };
      buckets.set(key, bucket);
    }

    bucket.count += 1;

    if (bucket.count > max) {
      const retryAfter = Math.max(1, Math.ceil((bucket.reset - now) / 1000));
      res.set('Retry-After', String(retryAfter));
      return res.status(429).json({ error: message });
    }

    return next();
  };
}
