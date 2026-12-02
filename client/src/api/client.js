// Base URL backend API (Presentation Layer berkomunikasi ke Business Logic Layer via REST/JSON)
const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

export function getToken() {
  return localStorage.getItem('token');
}

/**
 * Helper fetch terpusat: otomatis menyisipkan token JWT admin (jika ada)
 * dan mem-parse respons JSON tanpa reload halaman.
 */
export async function apiFetch(path, options = {}) {
  const token = getToken();
  const isFormData = options.body instanceof FormData;

  const headers = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers,
  };

  const res = await fetch(`${API_URL}${path}`, {
    ...options,
    headers,
  });

  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(payload.error || `Request gagal (${res.status})`);
  }
  return payload;
}
