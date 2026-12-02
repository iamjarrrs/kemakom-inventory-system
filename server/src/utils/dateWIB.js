const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

/**
 * Konversi 'YYYY-MM-DD' ke Date UTC yang merepresentasikan 00:00:00.000 WIB.
 */
export function startOfDayWIB(dateStr) {
  return new Date(`${dateStr}T00:00:00.000+07:00`);
}

/**
 * Konversi 'YYYY-MM-DD' ke Date UTC yang merepresentasikan 23:59:59.999 WIB.
 */
export function endOfDayWIB(dateStr) {
  return new Date(`${dateStr}T23:59:59.999+07:00`);
}

/**
 * Mengembalikan awal hari ini dalam WIB (00:00:00.000+07:00) sebagai Date UTC.
 */
export function startOfTodayWIB() {
  const nowWIB = new Date(Date.now() + WIB_OFFSET_MS);
  const yyyy = nowWIB.getUTCFullYear();
  const mm = String(nowWIB.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(nowWIB.getUTCDate()).padStart(2, '0');
  return startOfDayWIB(`${yyyy}-${mm}-${dd}`);
}

/**
 * Mengembalikan akhir hari ini dalam WIB (23:59:59.999+07:00) sebagai Date UTC.
 */
export function endOfTodayWIB() {
  const nowWIB = new Date(Date.now() + WIB_OFFSET_MS);
  const yyyy = nowWIB.getUTCFullYear();
  const mm = String(nowWIB.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(nowWIB.getUTCDate()).padStart(2, '0');
  return endOfDayWIB(`${yyyy}-${mm}-${dd}`);
}

export function isOverdue(tglKembaliRencana, status) {
  return status === 'DIPINJAM' && new Date(tglKembaliRencana) < new Date();
}
