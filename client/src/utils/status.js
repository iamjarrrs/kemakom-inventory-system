export const STATUS_LABEL = {
  MENUNGGU: 'Menunggu',
  DISETUJUI: 'Disetujui',
  DITOLAK: 'Ditolak',
  DIPINJAM: 'Dipinjam',
  SELESAI: 'Selesai',
  DIBATALKAN: 'Dibatalkan',
};

export function statusLabel(status) {
  return STATUS_LABEL[status] || status || '-';
}
