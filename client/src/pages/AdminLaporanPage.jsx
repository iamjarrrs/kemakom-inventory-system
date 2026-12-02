import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { apiFetch, getToken } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { STATUS_LABEL } from '../utils/status.js';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

export default function AdminLaporanPage() {
  const { user, loading: authLoading } = useAuth();
  const [ringkasan, setRingkasan] = useState(null);
  const [opname, setOpname] = useState([]);
  const [detailSesi, setDetailSesi] = useState(null);
  const [error, setError] = useState('');

  async function openDetail(id) {
    setError('');
    try {
      const res = await apiFetch(`/opname/${id}`);
      setDetailSesi(res.data);
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    if (user?.role !== 'ADMIN') return;
    Promise.all([apiFetch('/laporan/ringkasan'), apiFetch('/opname')])
      .then(([r, o]) => {
        setRingkasan(r.data);
        setOpname(o.data || []);
      })
      .catch((err) => setError(err.message));
  }, [user]);

  async function download(path, filename) {
    setError('');
    try {
      const token = getToken();
      const res = await fetch(`${API_URL}${path}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error(`Gagal mengunduh (${res.status})`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.message);
    }
  }

  if (authLoading) return <div className="p-8 text-center">Memuat...</div>;
  if (!user || user.role !== 'ADMIN') return <Navigate to="/login" replace />;

  const s = ringkasan?.status_peminjaman || {};

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div>
          <Link to="/admin" className="text-sm link link-primary">&larr; Dashboard Admin</Link>
          <h1 className="text-2xl font-bold">Laporan Rekonsiliasi</h1>
          <p className="text-sm text-base-content/60">Ringkasan akurasi stok, verifikasi, dan jejak audit.</p>
        </div>
        <button className="btn btn-sm btn-outline" onClick={() => download('/laporan/mutasi.csv', 'mutasi-stok.csv')}>
          Export Mutasi CSV
        </button>
      </div>

      {error && <div className="alert alert-error py-2 text-sm">{error}</div>}

      {!ringkasan ? (
        <div className="p-8 text-center"><span className="loading loading-spinner" /></div>
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <Stat title="Barang Aktif" value={ringkasan.total_barang} desc={`${ringkasan.total_kategori} kategori`} />
            <Stat title="Total Mutasi" value={ringkasan.total_mutasi} desc="baris ledger" />
            <Stat title="Overdue" value={ringkasan.overdue} desc="peminjaman terlambat" valueClass="text-error" />
            <Stat title="Rasio Terverifikasi" value={`${ringkasan.rasio_terverifikasi_persen}%`} desc="peminjaman dipinjam/selesai" valueClass="text-success" />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="card bg-base-100 shadow-sm p-4">
              <h2 className="font-bold mb-2">Status Peminjaman</h2>
              <div className="space-y-1 text-sm">
                {['MENUNGGU','DISETUJUI','DIPINJAM','SELESAI','DITOLAK','DIBATALKAN'].map((k) => (
                  <div key={k} className="flex justify-between border-b border-[var(--kemakom-border)] py-1">
                    <span>{STATUS_LABEL[k] || k}</span><span>{s[k] || 0}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="card bg-base-100 shadow-sm p-4">
              <h2 className="font-bold mb-2">Verifikasi & Karantina</h2>
              <div className="space-y-2 text-sm">
                <Row label="Peminjaman menunggu verifikasi" value={ringkasan.menunggu_verifikasi_loan} />
                <Row label="Unit menunggu verifikasi" value={ringkasan.menunggu_verifikasi_unit} />
                <div className="alert alert-warning text-xs py-2 mt-2">
                  Unit menunggu verifikasi sudah tercatat kembali secara fisik, tetapi belum bisa dipinjam sampai admin memverifikasi.
                </div>
              </div>
            </div>
          </div>

          <div className="card bg-base-100 shadow-sm p-4 space-y-3">
            <h2 className="font-bold">Hitung Fisik Terakhir</h2>
            {!ringkasan.opname_terakhir ? (
              <p className="text-sm text-base-content/60">Belum ada sesi hitung fisik.</p>
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-sm">
                <StatSmall label="Sesi" value={ringkasan.opname_terakhir.judul} />
                <StatSmall label="Akurasi Item" value={`${ringkasan.opname_terakhir.akurasi_item_persen}%`} />
                <StatSmall label="Coverage" value={`${ringkasan.opname_terakhir.coverage_persen}%`} />
                <StatSmall label="Item Selisih" value={ringkasan.opname_terakhir.selisih} />
              </div>
            )}
          </div>

          <div className="card bg-base-100 shadow-sm p-4 space-y-3">
            <div>
              <h2 className="font-bold">Export Laporan Selisih Hitung Fisik</h2>
              <p className="text-xs text-base-content/60">
                Cakupan = persentase barang yang sudah dihitung dari total barang dalam sesi.
              </p>
            </div>
            {opname.length === 0 ? (
              <p className="text-sm text-base-content/60">Belum ada sesi.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="table table-sm">
                  <thead>
                    <tr>
                      <th>Nama Sesi</th>
                      <th>Status</th>
                      <th>Sudah Dihitung</th>
                      <th>Total Barang</th>
                      <th>Cakupan</th>
                      <th>Item Selisih</th>
                      <th>Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {opname.map((s) => {
                      const cakupan = s.total_item ? ((s.dihitung / s.total_item) * 100).toFixed(0) : 0;
                      return (
                        <tr key={s.id}>
                          <td className="font-medium">{s.judul}</td>
                          <td>
                            <span className={`badge badge-sm ${s.status === 'SELESAI' ? 'badge-success' : 'badge-warning'}`}>
                              {s.status === 'SELESAI' ? 'Selesai' : s.status === 'DRAFT' ? 'Draf' : s.status}
                            </span>
                          </td>
                          <td>{s.dihitung}</td>
                          <td>{s.total_item}</td>
                          <td>{cakupan}%</td>
                          <td>{s.berselisih}</td>
                          <td className="space-x-1">
                            <button className="btn btn-xs btn-ghost" onClick={() => openDetail(s.id)}>Detail</button>
                            <button className="btn btn-xs btn-outline" onClick={() => download(`/laporan/opname/${s.id}/selisih.csv`, `opname-${s.id}-detail.csv`)}>
                              Unduh CSV
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
      {detailSesi && (
        <div className="modal modal-open">
          <div className="modal-box max-w-4xl space-y-3">
            <div className="flex justify-between items-start gap-2">
              <div>
                <h3 className="font-bold text-lg">Detail Hitung Fisik: {detailSesi.judul}</h3>
                <p className="text-xs text-base-content/60">Status: {detailSesi.status === 'SELESAI' ? 'Selesai' : detailSesi.status === 'DRAFT' ? 'Draf' : detailSesi.status}</p>
              </div>
              <button className="btn btn-sm btn-ghost" onClick={() => setDetailSesi(null)}>Tutup</button>
            </div>
            <div className="overflow-x-auto max-h-[60vh]">
              <table className="table table-xs">
                <thead>
                  <tr>
                    <th>Barang</th>
                    <th>Dimiliki</th>
                    <th>Stok Terkini</th>
                    <th>Status Hitung</th>
                    <th>Snapshot Sistem</th>
                    <th>Fisik</th>
                    <th>Selisih</th>
                    <th>Rusak</th>
                    <th>Alasan</th>
                  </tr>
                </thead>
                <tbody>
                  {detailSesi.detail.map((d) => {
                    const sudah = d.qty_sistem_snapshot !== null;
                    return (
                      <tr key={d.id}>
                        <td>{d.barang?.kode_barang} - {d.barang?.nama}</td>
                        <td>{d.dimiliki ?? '-'}</td>
                        <td>{d.on_hand_sekarang ?? '-'}</td>
                        <td>{sudah ? <span className="badge badge-success badge-xs">Sudah dihitung</span> : <span className="badge badge-ghost badge-xs">Belum dihitung</span>}</td>
                        <td>{sudah ? d.qty_sistem_snapshot : '-'}</td>
                        <td>{sudah ? d.qty_fisik : '-'}</td>
                        <td className={sudah && d.selisih !== 0 ? 'text-warning font-semibold' : ''}>{sudah ? d.selisih : '-'}</td>
                        <td>{sudah ? d.qty_fisik_rusak : '-'}</td>
                        <td>{d.alasan_selisih || '-'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

function Stat({ title, value, desc, valueClass = '' }) {
  return (
    <div className="stat bg-base-100 shadow-sm rounded-box p-4">
      <div className="stat-title text-xs">{title}</div>
      <div className={`stat-value text-2xl ${valueClass}`}>{value}</div>
      <div className="stat-desc text-xs">{desc}</div>
    </div>
  );
}

function StatSmall({ label, value }) {
  return (
    <div className="bg-base-300 rounded p-2">
      <div className="text-xs text-base-content/60">{label}</div>
      <div className="font-semibold">{value}</div>
    </div>
  );
}

function Row({ label, value }) {
  return <div className="flex justify-between border-b border-[var(--kemakom-border)] py-1"><span>{label}</span><span className="font-semibold">{value}</span></div>;
}
