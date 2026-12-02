import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { apiFetch } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { statusLabel } from '../utils/status.js';

export default function AdminPeminjamanPage() {
  const { user, loading: authLoading } = useAuth();
  const [rows, setRows] = useState([]);
  const [tab, setTab] = useState('ALL');
  const [detailTarget, setDetailTarget] = useState(null);
  const [rejectTarget, setRejectTarget] = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const [serahTarget, setSerahTarget] = useState(null);
  const [serahQty, setSerahQty] = useState({});
  const [kembaliTarget, setKembaliTarget] = useState(null);
  const [kembaliQty, setKembaliQty] = useState({});
  const [verifTarget, setVerifTarget] = useState(null);
  const [verifCatatan, setVerifCatatan] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function loadData(activeTab = tab) {
    try {
      let query = '';
      if (activeTab === 'VERIF') query = '?perlu_verifikasi=true';
      else if (activeTab !== 'ALL') query = `?status=${activeTab}`;

      const res = await apiFetch(`/peminjaman${query}`);
      setRows(res.data);
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    if (user?.role === 'ADMIN') loadData(tab);
  }, [user, tab]);

  if (authLoading) return <div className="p-8 text-center">Memuat...</div>;
  if (!user || user.role !== 'ADMIN') return <Navigate to="/login" replace />;

  async function handleApprove(id) {
    setError('');
    setMessage('');
    try {
      await apiFetch(`/peminjaman/${id}/approve`, { method: 'PATCH', body: JSON.stringify({}) });
      setMessage('Peminjaman disetujui');
      loadData();
    } catch (err) {
      setError(err.message);
    }
  }

  function openReject(r) {
    setError('');
    setMessage('');
    setRejectReason('');
    setRejectTarget(r);
  }

  async function handleReject(e) {
    e.preventDefault();
    if (!rejectTarget) return;
    if (!String(rejectReason).trim()) {
      setError('Alasan penolakan wajib diisi');
      return;
    }
    setError('');
    setMessage('');
    try {
      await apiFetch(`/peminjaman/${rejectTarget.id}/reject`, {
        method: 'PATCH',
        body: JSON.stringify({ catatan_proses: String(rejectReason).trim() }),
      });
      setMessage('Peminjaman ditolak');
      setRejectTarget(null);
      setRejectReason('');
      loadData();
    } catch (err) {
      setError(err.message);
    }
  }

  function openVerif(r) {
    setError('');
    setMessage('');
    setVerifCatatan('');
    setVerifTarget(r);
  }

  async function handleVerifikasi(e) {
    e.preventDefault();
    if (!verifTarget) return;
    setError('');
    setMessage('');
    try {
      await apiFetch(`/peminjaman/${verifTarget.id}/verifikasi`, {
        method: 'PATCH',
        body: JSON.stringify({ catatan_verifikasi: verifCatatan }),
      });
      setMessage('Barang berhasil diverifikasi dan bisa dipinjam kembali.');
      setVerifTarget(null);
      setVerifCatatan('');
      loadData();
    } catch (err) {
      setError(err.message);
    }
  }

  function pendingVerifikasi(r) {
    return r.detail.reduce((sum, d) => sum + (d.qty_menunggu_verifikasi || 0), 0);
  }

  function openSerah(r) {
    setError('');
    setMessage('');
    const init = {};
    for (const d of r.detail) init[d.barang_id] = d.qty_diminta;
    setSerahQty(init);
    setSerahTarget(r);
  }

  async function handleSerahTerima(e) {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      await apiFetch(`/peminjaman/${serahTarget.kode_pinjam}/serah-terima`, {
        method: 'POST',
        body: JSON.stringify({
          items: serahTarget.detail.map((d) => ({
            barang_id: d.barang_id,
            qty_diserahkan: Number(serahQty[d.barang_id] ?? 0),
          })),
          catatan_proses: 'Serah terima dicatat oleh admin',
        }),
      });
      setMessage('Serah terima berhasil dicatat');
      setSerahTarget(null);
      loadData();
    } catch (err) {
      setError(err.message);
    }
  }

  function openKembali(r) {
    setError('');
    setMessage('');
    const init = {};
    for (const d of r.detail) {
      const sisa =
        (d.qty_diserahkan ?? 0) - (d.qty_kembali_baik + d.qty_rusak + d.qty_hilang);
      init[d.barang_id] = { baik: Math.max(0, sisa), rusak: 0, hilang: 0 };
    }
    setKembaliQty(init);
    setKembaliTarget(r);
  }

  async function handleKembali(e) {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      await apiFetch(`/peminjaman/${kembaliTarget.kode_pinjam}/kembali`, {
        method: 'POST',
        body: JSON.stringify({
          items: kembaliTarget.detail.map((d) => ({
            barang_id: d.barang_id,
            qty_kembali_baik: Number(kembaliQty[d.barang_id]?.baik ?? 0),
            qty_rusak: Number(kembaliQty[d.barang_id]?.rusak ?? 0),
            qty_hilang: Number(kembaliQty[d.barang_id]?.hilang ?? 0),
          })),
          catatan_proses: 'Pengembalian dicatat oleh admin',
        }),
      });
      setMessage('Pengembalian dicatat. Barang yang kembali baik akan dicek admin dulu sebelum bisa dipinjam lagi.');
      setKembaliTarget(null);
      loadData();
    } catch (err) {
      setError(err.message);
    }
  }


  function buildTimeline(r) {
    const events = [];
    if (r.created_at) events.push({ at: r.created_at, label: 'Pengajuan dibuat', by: r.nama_peminjam || 'Peminjam' });
    if (r.tgl_diproses || ['DISETUJUI','DITOLAK','DIBATALKAN'].includes(r.status)) {
      const label = r.status === 'DITOLAK' ? 'Ditolak admin' : r.status === 'DIBATALKAN' ? 'Dibatalkan' : 'Disetujui admin';
      events.push({ at: r.tgl_diproses || r.updated_at, label, by: r.diproses_oleh ? 'Admin' : (r.status === 'DIBATALKAN' ? 'Peminjam/Admin' : '-') });
    }
    if (r.tgl_serah_terima) events.push({ at: r.tgl_serah_terima, label: 'Barang diambil/serah terima', by: r.diambil_oleh ? 'Admin' : 'Peminjam (self-service)' });
    if (r.tgl_kembali_aktual) events.push({ at: r.tgl_kembali_aktual, label: 'Semua barang kembali', by: r.dikembalikan_oleh ? 'Admin' : 'Peminjam (self-service)' });
    if (r.diverifikasi_at) events.push({ at: r.diverifikasi_at, label: 'Diverifikasi admin', by: 'Admin' });
    return events.filter(e => e.at).sort((a,b)=>new Date(a.at)-new Date(b.at));
  }

  const tabs = [
    ['ALL', 'Semua'],
    ['MENUNGGU', 'Menunggu'],
    ['DISETUJUI', 'Disetujui'],
    ['DIPINJAM', 'Dipinjam'],
    ['VERIF', 'Perlu Dicek'],
    ['SELESAI', 'Selesai'],
  ];

  return (
    <div className="space-y-4">
      <div>
        <Link to="/admin" className="text-sm link link-primary">&larr; Dashboard Admin</Link>
        <h1 className="text-2xl font-bold">Kelola Peminjaman</h1>
      </div>

      <div className="tabs tabs-boxed w-fit">
        {tabs.map(([key, label]) => (
          <button
            key={key}
            className={`tab tab-sm ${tab === key ? 'tab-active' : ''}`}
            onClick={() => setTab(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {message && <div className="alert alert-success py-2 text-sm">{message}</div>}
      {error && <div className="alert alert-error py-2 text-sm">{error}</div>}

      <div className="space-y-3">
        {rows.length === 0 ? (
          <div className="card bg-base-100 p-8 text-center text-base-content/60">Tidak ada data.</div>
        ) : (
          rows.map((r) => (
            <div
              key={r.id}
              onClick={() => setDetailTarget(r)}
              className="card bg-base-100 shadow-sm p-4 space-y-2 cursor-pointer hover:shadow-md transition"
            >
              <div className="flex flex-wrap justify-between gap-2">
                <div>
                  <span className="font-mono text-xs text-base-content/60">{r.kode_pinjam}</span>
                  <h2 className="font-bold">{r.kegiatan} — {r.nama_peminjam} ({r.nim_peminjam})</h2>
                  <p className="text-xs text-base-content/70">
                    WA: {r.no_wa_peminjam} &bull;{' '}
                    {new Date(r.tgl_pinjam_rencana).toLocaleDateString('id-ID')} s/d{' '}
                    {new Date(r.tgl_kembali_rencana).toLocaleDateString('id-ID')}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="badge badge-primary">{statusLabel(r.status)}</span>
                  {r.terlambat && <span className="badge badge-error">TERLAMBAT</span>}
                  {pendingVerifikasi(r) > 0 ? (
                    <span className="badge badge-warning badge-outline">
                      Menunggu dicek: {pendingVerifikasi(r)} unit
                    </span>
                  ) : r.diverifikasi_at ? (
                    <span className="badge badge-success badge-outline">Terverifikasi</span>
                  ) : null}
                </div>
              </div>

              <div className="text-sm flex flex-wrap gap-2">
                {r.detail.map((d) => (
                  <span key={d.id} className="badge badge-ghost">
                    {d.barang.nama}: {d.qty_diminta} {d.barang.satuan}
                    {d.qty_diserahkan != null ? ` (ambil ${d.qty_diserahkan}, balik ${d.qty_kembali_baik})` : ''}
                  </span>
                ))}
              </div>

              {(r.foto_serah_url || r.foto_kembali_url) && (
                <div className="flex gap-3 text-xs" onClick={(e) => e.stopPropagation()}>
                  {r.foto_serah_url && (
                    <a href={r.foto_serah_url} target="_blank" rel="noreferrer" className="link link-primary">
                      Lihat Foto Ambil
                    </a>
                  )}
                  {r.foto_kembali_url && (
                    <a href={r.foto_kembali_url} target="_blank" rel="noreferrer" className="link link-primary">
                      Lihat Foto Kembali
                    </a>
                  )}
                </div>
              )}

              <div className="flex flex-wrap gap-2 pt-2 border-t border-[var(--kemakom-border)]" onClick={(e) => e.stopPropagation()}>
                {r.status === 'MENUNGGU' && (
                  <>
                    <button onClick={() => handleApprove(r.id)} className="btn btn-xs btn-success">
                      Setujui
                    </button>
                    <button onClick={() => openReject(r)} className="btn btn-xs btn-error btn-outline">
                      Tolak
                    </button>
                  </>
                )}
                {r.status === 'DISETUJUI' && (
                  <button onClick={() => openSerah(r)} className="btn btn-xs btn-primary">
                    Catat Serah Terima
                  </button>
                )}
                {['DIPINJAM', 'SELESAI'].includes(r.status) &&
                  r.detail.some(
                    (d) =>
                      (d.qty_diserahkan ?? 0) -
                        (d.qty_kembali_baik + d.qty_rusak + d.qty_hilang) >
                      0
                  ) && (
                    <button onClick={() => openKembali(r)} className="btn btn-xs btn-info">
                      Catat Pengembalian
                    </button>
                  )}
                {pendingVerifikasi(r) > 0 && (
                  <button onClick={() => openVerif(r)} className="btn btn-xs btn-warning">
                    Tandai Terverifikasi
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {verifTarget && (
        <div className="modal modal-open">
          <div className="modal-box max-w-md space-y-3">
            <h3 className="font-bold text-lg">Verifikasi Pengembalian</h3>
            <p className="text-sm text-base-content/70">
              {verifTarget.kode_pinjam} &bull; {verifTarget.nama_peminjam} — {verifTarget.kegiatan}
            </p>
            <form onSubmit={handleVerifikasi} className="space-y-3">
              <div className="form-control">
                <label className="label py-1"><span className="label-text">Catatan verifikasi (opsional)</span></label>
                <textarea
                  className="textarea textarea-bordered w-full"
                  value={verifCatatan}
                  onChange={(e) => setVerifCatatan(e.target.value)}
                  placeholder="Contoh: Barang lengkap & kondisi baik"
                />
              </div>
              <div className="modal-action">
                <button type="button" className="btn btn-ghost" onClick={() => setVerifTarget(null)}>Batal</button>
                <button type="submit" className="btn btn-primary">Tandai Terverifikasi</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {rejectTarget && (
        <div className="modal modal-open">
          <div className="modal-box max-w-md space-y-3">
            <h3 className="font-bold text-lg">Tolak Peminjaman</h3>
            <p className="text-sm text-base-content/70">
              {rejectTarget.kode_pinjam} &bull; {rejectTarget.nama_peminjam} — {rejectTarget.kegiatan}
            </p>
            <form onSubmit={handleReject} className="space-y-3">
              <div className="form-control">
                <label className="label py-1"><span className="label-text">Alasan penolakan</span></label>
                <textarea
                  className="textarea textarea-bordered w-full"
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="Contoh: Stok tidak mencukupi / jadwal bentrok"
                  required
                />
              </div>
              <div className="modal-action">
                <button type="button" className="btn btn-ghost" onClick={() => setRejectTarget(null)}>Batal</button>
                <button type="submit" className="btn btn-error">Tolak Peminjaman</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {detailTarget && (
        <div className="modal modal-open">
          <div className="modal-box max-w-2xl space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-mono text-xs text-base-content/60">
                  {detailTarget.kode_pinjam} &bull; PIN: {detailTarget.pin_akses}
                </p>
                <h3 className="font-bold text-lg">{detailTarget.kegiatan}</h3>
              </div>
              <span className="badge badge-primary">{statusLabel(detailTarget.status)}</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm bg-base-300 p-3 rounded-box">
              <div><strong>Peminjam:</strong> {detailTarget.nama_peminjam} ({detailTarget.nim_peminjam})</div>
              <div><strong>No. WA:</strong> {detailTarget.no_wa_peminjam}</div>
              <div>
                <strong>Rencana:</strong>{' '}
                {new Date(detailTarget.tgl_pinjam_rencana).toLocaleDateString('id-ID')} s/d{' '}
                {new Date(detailTarget.tgl_kembali_rencana).toLocaleDateString('id-ID')}
              </div>
              <div>
                <strong>Ambil Aktual:</strong>{' '}
                {detailTarget.tgl_serah_terima
                  ? new Date(detailTarget.tgl_serah_terima).toLocaleString('id-ID')
                  : '-'}
                {detailTarget.tgl_serah_terima && (
                  <span className="ml-1 badge badge-xs badge-outline">
                    {detailTarget.diambil_oleh ? 'Dicatat admin' : 'Dicatat peminjam'}
                  </span>
                )}
              </div>
              <div>
                <strong>Kembali Aktual:</strong>{' '}
                {detailTarget.tgl_kembali_aktual
                  ? new Date(detailTarget.tgl_kembali_aktual).toLocaleString('id-ID')
                  : '-'}
                {detailTarget.tgl_kembali_aktual && (
                  <span className="ml-1 badge badge-xs badge-outline">
                    {detailTarget.dikembalikan_oleh ? 'Dicatat admin' : 'Dicatat peminjam'}
                  </span>
                )}
              </div>
              <div>
                <strong>Verifikasi:</strong>{' '}
                {detailTarget.diverifikasi_at
                  ? new Date(detailTarget.diverifikasi_at).toLocaleString('id-ID')
                  : 'Belum terverifikasi'}
              </div>
              {detailTarget.catatan_peminjam && (
                <div className="sm:col-span-2"><strong>Catatan Peminjam:</strong> {detailTarget.catatan_peminjam}</div>
              )}
              {detailTarget.catatan_proses && (
                <div className="sm:col-span-2"><strong>Catatan Admin:</strong> {detailTarget.catatan_proses}</div>
              )}
              {detailTarget.catatan_verifikasi && (
                <div className="sm:col-span-2"><strong>Catatan Verifikasi:</strong> {detailTarget.catatan_verifikasi}</div>
              )}
            </div>

            <div>
              <h4 className="font-semibold text-sm mb-2">Timeline</h4>
              <ul className="space-y-1 text-xs">
                {buildTimeline(detailTarget).map((ev, i) => (
                  <li key={i} className="flex gap-2">
                    <span className="text-base-content/60 whitespace-nowrap">{new Date(ev.at).toLocaleString('id-ID')}</span>
                    <span>— <strong>{ev.label}</strong> <span className="text-base-content/60">({ev.by})</span></span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="overflow-x-auto">
              <table className="table table-xs">
                <thead>
                  <tr>
                    <th>Barang</th>
                    <th>Diminta</th>
                    <th>Diambil</th>
                    <th>Baik</th>
                    <th>Rusak</th>
                    <th>Hilang</th>
                    <th>Menunggu Dicek</th>
                  </tr>
                </thead>
                <tbody>
                  {detailTarget.detail.map((d) => (
                    <tr key={d.id}>
                      <td>{d.barang.nama}</td>
                      <td>{d.qty_diminta} {d.barang.satuan}</td>
                      <td>{d.qty_diserahkan ?? '-'}</td>
                      <td>{d.qty_kembali_baik}</td>
                      <td>{d.qty_rusak}</td>
                      <td>{d.qty_hilang}</td>
                      <td>{d.qty_menunggu_verifikasi || 0}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {(detailTarget.foto_serah_url || detailTarget.foto_kembali_url) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {detailTarget.foto_serah_url && (
                  <div>
                    <p className="text-xs font-semibold mb-1">Foto Bukti Ambil</p>
                    <img src={detailTarget.foto_serah_url} alt="Bukti Ambil" className="rounded border max-h-48 w-full object-cover" />
                  </div>
                )}
                {detailTarget.foto_kembali_url && (
                  <div>
                    <p className="text-xs font-semibold mb-1">Foto Bukti Kembali</p>
                    <img src={detailTarget.foto_kembali_url} alt="Bukti Kembali" className="rounded border max-h-48 w-full object-cover" />
                  </div>
                )}
              </div>
            )}

            <div className="modal-action">
              <button className="btn btn-sm" onClick={() => setDetailTarget(null)}>Tutup</button>
            </div>
          </div>
        </div>
      )}

      {serahTarget && (
        <div className="modal modal-open">
          <div className="modal-box max-w-xl space-y-3">
            <h3 className="font-bold text-lg">Catat Serah Terima</h3>
            <p className="font-mono text-xs text-base-content/60">
              {serahTarget.kode_pinjam} &bull; {serahTarget.nama_peminjam}
            </p>
            <form onSubmit={handleSerahTerima} className="space-y-3">
              {serahTarget.detail.map((d) => (
                <div key={d.id} className="flex items-center justify-between gap-3">
                  <span className="text-sm">
                    {d.barang.nama} <span className="text-base-content/60">(maks. {d.qty_diminta} {d.barang.satuan})</span>
                  </span>
                  <input
                    type="number"
                    min="0"
                    max={d.qty_diminta}
                    className="input input-bordered input-sm w-24"
                    value={serahQty[d.barang_id] ?? 0}
                    onChange={(e) => setSerahQty({ ...serahQty, [d.barang_id]: e.target.value })}
                  />
                </div>
              ))}
              <div className="alert alert-info text-xs py-2">
                <span><strong>Dicatat sebagai admin (cadangan).</strong> Utamakan peminjam mencatat sendiri lewat halaman Lacak. Stok berkurang saat serah terima. Jika nanti ada barang kembali baik, barang itu perlu dicek admin dulu sebelum bisa dipinjam lagi.</span>
              </div>
              <div className="modal-action">
                <button type="button" className="btn btn-ghost" onClick={() => setSerahTarget(null)}>
                  Batal
                </button>
                <button type="submit" className="btn btn-primary">Simpan Serah Terima</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {kembaliTarget && (
        <div className="modal modal-open">
          <div className="modal-box max-w-2xl space-y-3">
            <h3 className="font-bold text-lg">Catat Pengembalian</h3>
            <p className="font-mono text-xs text-base-content/60">
              {kembaliTarget.kode_pinjam} &bull; {kembaliTarget.nama_peminjam}
            </p>
            <form onSubmit={handleKembali} className="space-y-3">
              {kembaliTarget.detail.map((d) => {
                const sisa =
                  (d.qty_diserahkan ?? 0) -
                  (d.qty_kembali_baik + d.qty_rusak + d.qty_hilang);
                if (sisa <= 0) return null;
                const habis = ['REDUKSI', 'P3K', 'HABIS_PAKAI'].includes(d.barang.sifat_barang);
                return (
                  <div key={d.id} className="p-3 bg-base-300 rounded-box space-y-2">
                    <div className="text-sm font-semibold">
                      {d.barang.nama} <span className="font-normal">(sisa di luar: {sisa} {d.barang.satuan})</span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="text-xs">Baik / Sisa Utuh</label>
                        <input
                          type="number"
                          min="0"
                          max={sisa}
                          className="input input-bordered input-sm w-full"
                          value={kembaliQty[d.barang_id]?.baik ?? 0}
                          onChange={(e) =>
                            setKembaliQty({
                              ...kembaliQty,
                              [d.barang_id]: { ...kembaliQty[d.barang_id], baik: e.target.value },
                            })
                          }
                        />
                      </div>
                      {!habis && (
                        <>
                          <div>
                            <label className="text-xs">Rusak</label>
                            <input
                              type="number"
                              min="0"
                              max={sisa}
                              className="input input-bordered input-sm w-full"
                              value={kembaliQty[d.barang_id]?.rusak ?? 0}
                              onChange={(e) =>
                                setKembaliQty({
                                  ...kembaliQty,
                                  [d.barang_id]: { ...kembaliQty[d.barang_id], rusak: e.target.value },
                                })
                              }
                            />
                          </div>
                          <div>
                            <label className="text-xs">Hilang</label>
                            <input
                              type="number"
                              min="0"
                              max={sisa}
                              className="input input-bordered input-sm w-full"
                              value={kembaliQty[d.barang_id]?.hilang ?? 0}
                              onChange={(e) =>
                                setKembaliQty({
                                  ...kembaliQty,
                                  [d.barang_id]: { ...kembaliQty[d.barang_id], hilang: e.target.value },
                                })
                              }
                            />
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
              <div className="alert alert-warning text-xs py-2">
                <span><strong>Dicatat sebagai admin (cadangan).</strong> Barang kembali baik akan dicatat masuk, tapi perlu dicek admin dulu sebelum bisa dipinjam lagi. Barang rusak/hilang tidak menambah stok.</span>
              </div>
              <div className="modal-action">
                <button type="button" className="btn btn-ghost" onClick={() => setKembaliTarget(null)}>
                  Batal
                </button>
                <button type="submit" className="btn btn-primary">Simpan Pengembalian</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
