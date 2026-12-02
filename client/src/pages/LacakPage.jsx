import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { apiFetch } from '../api/client.js';
import { statusLabel } from '../utils/status.js';

export default function LacakPage() {
  const [searchParams] = useSearchParams();
  const initialKode = searchParams.get('kode') || '';
  const initialPin = searchParams.get('pin') || '';

  const [mode, setMode] = useState(initialKode && initialPin ? 'kelola' : 'jadwal');

  // Mode 1: Cek Jadwal Barang Publik (tanpa PII)
  const [cariBarang, setCariBarang] = useState('');
  const [jadwalHasil, setJadwalHasil] = useState([]);
  const [jadwalLoading, setJadwalLoading] = useState(false);

  // Mode 2: Kelola Pinjaman via Kode + PIN
  const [kode, setKode] = useState(initialKode);
  const [pin, setPin] = useState(initialPin);
  const [loan, setLoan] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [serahQty, setSerahQty] = useState({});
  const [kembaliQty, setKembaliQty] = useState({});
  const [fotoFile, setFotoFile] = useState(null);
  const [showReturnForm, setShowReturnForm] = useState(false);
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [busy, setBusy] = useState(false);

  async function handleCariJadwal(e) {
    e.preventDefault();
    if (!cariBarang.trim()) return;
    setJadwalLoading(true);
    setError('');
    try {
      const res = await apiFetch(`/barang/jadwal?q=${encodeURIComponent(cariBarang.trim())}`);
      setJadwalHasil(res.data);
    } catch (err) {
      setError(err.message);
    } finally {
      setJadwalLoading(false);
    }
  }

  async function fetchLoan(k = kode, p = pin) {
    if (!k || !p) return;
    setError('');
    try {
      const res = await apiFetch('/peminjaman/lacak', {
        method: 'POST',
        body: JSON.stringify({ kode_pinjam: k, pin_akses: p }),
      });
      setLoan(res.data);

      const sInit = {};
      const kInit = {};
      for (const d of res.data.detail) {
        sInit[d.barang_id] = d.qty_diminta;
        const out = (d.qty_diserahkan ?? 0) - (d.qty_kembali_baik + d.qty_rusak + d.qty_hilang);
        kInit[d.barang_id] = { baik: Math.max(0, out), rusak: 0, hilang: 0 };
      }
      setSerahQty(sInit);
      setKembaliQty(kInit);
    } catch (err) {
      setLoan(null);
      setError(err.message);
    }
  }

  useEffect(() => {
    if (initialKode && initialPin) {
      fetchLoan(initialKode, initialPin);
    }
  }, []);

  async function handleCancel() {
    setBusy(true);
    setError('');
    try {
      await apiFetch(`/peminjaman/${loan.kode_pinjam}/cancel`, {
        method: 'PATCH',
        body: JSON.stringify({ pin_akses: pin }),
      });
      setShowCancelModal(false);
      setMessage('Pengajuan dibatalkan');
      fetchLoan();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleSerahTerima(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const fd = new FormData();
      fd.append('pin_akses', pin);
      fd.append(
        'items',
        JSON.stringify(
          loan.detail.map((d) => ({
            barang_id: d.barang_id,
            qty_diserahkan: Number(serahQty[d.barang_id] ?? d.qty_diminta),
          }))
        )
      );
      if (fotoFile) fd.append('foto', fotoFile);

      await apiFetch(`/peminjaman/${loan.kode_pinjam}/serah-terima`, {
        method: 'POST',
        body: fd,
      });
      setFotoFile(null);
      setMessage('Serah terima berhasil dicatat!');
      fetchLoan();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleKembali(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const fd = new FormData();
      fd.append('pin_akses', pin);
      fd.append(
        'items',
        JSON.stringify(
          loan.detail.map((d) => ({
            barang_id: d.barang_id,
            qty_kembali_baik: Number(kembaliQty[d.barang_id]?.baik ?? 0),
            qty_rusak: Number(kembaliQty[d.barang_id]?.rusak ?? 0),
            qty_hilang: Number(kembaliQty[d.barang_id]?.hilang ?? 0),
          }))
        )
      );
      if (fotoFile) fd.append('foto', fotoFile);

      await apiFetch(`/peminjaman/${loan.kode_pinjam}/kembali`, {
        method: 'POST',
        body: fd,
      });
      setFotoFile(null);
      setShowReturnForm(false);
      setMessage('Pengembalian dicatat. Barang yang kembali baik akan dicek admin dulu sebelum bisa dipinjam lagi.');
      fetchLoan();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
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
  const pendingVerif = loan
    ? loan.detail.reduce((sum, d) => sum + (d.qty_menunggu_verifikasi || 0), 0)
    : 0;

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <div className="tabs tabs-boxed w-full sm:w-fit">
        <button
          className={`tab tab-sm sm:tab-md text-xs sm:text-sm ${mode === 'jadwal' ? 'tab-active' : ''}`}
          onClick={() => {
            setMode('jadwal');
            setError('');
          }}
        >
          Cek Jadwal Barang
        </button>
        <button
          className={`tab tab-sm sm:tab-md text-xs sm:text-sm ${mode === 'kelola' ? 'tab-active' : ''}`}
          onClick={() => {
            setMode('kelola');
            setError('');
          }}
        >
          Kelola (Kode & PIN)
        </button>
      </div>

      {mode === 'jadwal' && (
        <div className="space-y-4">
          <div className="card bg-base-100 shadow-sm p-4 sm:p-6">
            <h1 className="text-xl sm:text-2xl font-bold mb-1">Lacak Jadwal Peminjaman Barang</h1>
            <p className="text-sm text-base-content/70 mb-4">
              Ketik nama barang (mis. <em>Terminal</em>) untuk melihat kegiatan serta tanggal pinjam & kembali tanpa menampilkan data pribadi peminjam.
            </p>
            <form onSubmit={handleCariJadwal} className="flex flex-col sm:flex-row gap-2">
              <input
                className="input input-bordered w-full min-w-0 sm:flex-1"
                placeholder="Ketik nama atau kode barang..."
                value={cariBarang}
                onChange={(e) => setCariBarang(e.target.value)}
                required
              />
              <button type="submit" className="btn btn-primary w-full sm:w-auto" disabled={jadwalLoading}>
                {jadwalLoading ? 'Mencari...' : 'Lacak'}
              </button>
            </form>
          </div>

          {jadwalHasil.map((b) => (
            <div key={b.id} className="card bg-base-100 shadow-sm p-5 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <span className="font-mono text-xs text-base-content/60">{b.kode_barang}</span>
                  <h2 className="font-bold text-lg">{b.nama}</h2>
                </div>
                <span className="badge badge-outline">
                  Stok di sekre: {b.on_hand} {b.satuan}
                </span>
              </div>

              {b.jadwal.length === 0 ? (
                <p className="text-sm text-success">Tidak ada jadwal peminjaman aktif saat ini.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="table table-xs">
                    <thead>
                      <tr>
                        <th>Kegiatan</th>
                        <th>Jumlah</th>
                        <th>Tgl Pinjam</th>
                        <th>Tgl Kembali</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {b.jadwal.map((j, idx) => (
                        <tr key={idx}>
                          <td className="font-medium">{j.kegiatan}</td>
                          <td>{j.qty} {b.satuan}</td>
                          <td>{new Date(j.tgl_pinjam_rencana).toLocaleDateString('id-ID')}</td>
                          <td>{new Date(j.tgl_kembali_rencana).toLocaleDateString('id-ID')}</td>
                          <td>
                            <span className={`badge badge-xs ${j.status === 'DIPINJAM' ? 'badge-warning' : 'badge-info'}`}>
                              {statusLabel(j.status)}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {mode === 'kelola' && (
        <>
          <div className="card bg-base-100 shadow-sm p-6">
            <h1 className="text-2xl font-bold mb-2">Kelola Peminjaman (Kode & PIN)</h1>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                fetchLoan();
              }}
              className="grid grid-cols-1 sm:grid-cols-3 gap-3"
            >
              <input
                className="input input-bordered"
                placeholder="Kode Pinjam (PJM-...)"
                value={kode}
                onChange={(e) => setKode(e.target.value)}
                required
              />
              <input
                className="input input-bordered"
                placeholder="PIN 4 digit"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                required
              />
              <button type="submit" className="btn btn-primary">Cari</button>
            </form>
          </div>

          {message && <div className="alert alert-success text-sm py-2">{message}</div>}
          {error && <div className="alert alert-error text-sm py-2">{error}</div>}

          {loan && (
            <div className="card bg-base-100 shadow-sm p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-mono text-sm text-base-content/60">{loan.kode_pinjam}</p>
                  <h2 className="text-xl font-bold">{loan.kegiatan}</h2>
                  <p className="text-sm text-base-content/70">
                    {loan.nama_peminjam} ({loan.nim_peminjam}) &bull;{' '}
                    {new Date(loan.tgl_pinjam_rencana).toLocaleDateString('id-ID')} s/d{' '}
                    {new Date(loan.tgl_kembali_rencana).toLocaleDateString('id-ID')}
                  </p>
                </div>
                <div className="flex gap-2 items-center">
                  <span className="badge badge-lg badge-primary">{statusLabel(loan.status)}</span>
                  {loan.terlambat && <span className="badge badge-error">TERLAMBAT</span>}
                </div>
              </div>

              {loan.catatan_proses && (
                <div className="alert text-sm py-2">
                  <span>Catatan admin: {loan.catatan_proses}</span>
                </div>
              )}

              <div>
                <h3 className="font-semibold text-sm mb-2">Riwayat Status</h3>
                <ul className="space-y-1 text-xs">
                  {buildTimeline(loan).map((ev, i) => (
                    <li key={i} className="flex gap-2">
                      <span className="text-base-content/60 whitespace-nowrap">{new Date(ev.at).toLocaleString('id-ID')}</span>
                      <span>— <strong>{ev.label}</strong> <span className="text-base-content/60">({ev.by})</span></span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="overflow-x-auto">
                <table className="table table-sm">
                  <thead>
                    <tr>
                      <th>Barang</th>
                      <th>Diminta</th>
                      <th>Diserahkan</th>
                      <th>Kembali (Baik / Rusak / Hilang)</th>
                      <th>Menunggu Dicek</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loan.detail.map((d) => (
                      <tr key={d.id}>
                        <td>
                          <div className="font-semibold">{d.barang.nama}</div>
                          <div className="text-xs text-base-content/60">
                            {d.barang.sifat_barang === 'P3K'
                              ? 'P3K'
                              : ['REDUKSI', 'HABIS_PAKAI'].includes(d.barang.sifat_barang)
                              ? 'Barang Habis Pakai / Reduksi'
                              : 'Barang Pinjam'}
                          </div>
                        </td>
                        <td>{d.qty_diminta} {d.barang.satuan}</td>
                        <td>{d.qty_diserahkan ?? '-'}</td>
                        <td>{d.qty_kembali_baik} / {d.qty_rusak} / {d.qty_hilang}</td>
                        <td>{d.qty_menunggu_verifikasi || 0}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {loan.status === 'MENUNGGU' && (
                <button onClick={() => setShowCancelModal(true)} disabled={busy} className="btn btn-error btn-outline btn-sm w-fit">
                  Batalkan Pengajuan
                </button>
              )}

              {loan.status === 'DISETUJUI' && (
                <form onSubmit={handleSerahTerima} className="border-t pt-4 space-y-3">
                  <h3 className="font-bold">Catat Serah Terima Mandiri (Ambil Barang)</h3>
                  {loan.detail.map((d) => (
                    <div key={d.id} className="flex items-center justify-between gap-2">
                      <span className="text-sm">{d.barang.nama} (maks. {d.qty_diminta})</span>
                      <input
                        type="number"
                        min="0"
                        max={d.qty_diminta}
                        className="input input-bordered input-sm w-24"
                        value={serahQty[d.barang_id] ?? d.qty_diminta}
                        onChange={(e) => setSerahQty({ ...serahQty, [d.barang_id]: e.target.value })}
                      />
                    </div>
                  ))}
                  <div className="form-control">
                    <label className="label"><span className="label-text">Foto Bukti Kondisi Saat Ambil (Opsional)</span></label>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="file-input file-input-bordered file-input-sm"
                      onChange={(e) => setFotoFile(e.target.files?.[0] || null)}
                    />
                  </div>
                  <button type="submit" disabled={busy} className="btn btn-primary btn-sm">
                    {busy ? 'Menyimpan...' : 'Konfirmasi Ambil Barang'}
                  </button>
                </form>
              )}

              {loan.status === 'DIPINJAM' && (
                <div className="alert alert-info text-sm py-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <strong>Barang sudah diambil.</strong> Pengambilan tercatat pada{' '}
                    {loan.tgl_serah_terima ? new Date(loan.tgl_serah_terima).toLocaleString('id-ID') : '-'}.
                    Jangan lupa kembalikan sesuai jadwal.
                    {pendingVerif > 0 && (
                      <span className="block text-warning font-semibold mt-1">
                        {pendingVerif} barang yang sudah kembali masih menunggu verifikasi admin.
                      </span>
                    )}
                  </div>
                  {!showReturnForm && (
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      onClick={() => setShowReturnForm(true)}
                    >
                      Kembalikan Barang
                    </button>
                  )}
                </div>
              )}

              {loan.status === 'SELESAI' && (
                <div className="alert alert-success text-sm py-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <strong>Peminjaman selesai.</strong>{' '}
                    {pendingVerif > 0
                      ? `${pendingVerif} barang yang sudah kembali masih menunggu verifikasi admin, jadi belum bisa dipinjam dulu.`
                      : 'Semua barang kembali sudah terverifikasi.'}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <a
                      href={`https://wa.me/${import.meta.env.VITE_ADMIN_WA || '6285724087334'}?text=${encodeURIComponent(
                        `Halo Admin Inventaris BEM, saya ${loan.nama_peminjam} (${loan.nim_peminjam}) telah mengembalikan barang untuk kegiatan "${loan.kegiatan}" dengan kode pinjam ${loan.kode_pinjam}. Mohon dicek/verifikasi, terima kasih.`
                      )}`}
                      target="_blank"
                      rel="noreferrer"
                      className="btn btn-xs btn-primary"
                    >
                      Konfirmasi via WhatsApp Admin
                    </a>
                    {!showReturnForm &&
                      loan.detail.some(
                        (d) =>
                          ['REDUKSI', 'P3K', 'HABIS_PAKAI'].includes(d.barang.sifat_barang) &&
                          (d.qty_diserahkan ?? 0) - (d.qty_kembali_baik + d.qty_rusak + d.qty_hilang) > 0
                      ) && (
                        <button
                          type="button"
                          className="btn btn-xs btn-outline"
                          onClick={() => setShowReturnForm(true)}
                        >
                          Kembalikan Sisa Reduksi / P3K
                        </button>
                      )}
                  </div>
                </div>
              )}

              {['DIPINJAM', 'SELESAI'].includes(loan.status) && showReturnForm && (
                <form onSubmit={handleKembali} className="border-t pt-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold">Form Pengembalian Barang</h3>
                    <button
                      type="button"
                      className="btn btn-xs btn-ghost"
                      onClick={() => setShowReturnForm(false)}
                    >
                      Tutup
                    </button>
                  </div>
                  {loan.detail.map((d) => {
                    const isHabis = ['REDUKSI', 'P3K', 'HABIS_PAKAI'].includes(d.barang.sifat_barang);
                    const maxSisa = (d.qty_diserahkan ?? 0) - (d.qty_kembali_baik + d.qty_rusak + d.qty_hilang);
                    if (maxSisa <= 0) return null;
                    return (
                      <div key={d.id} className="p-3 bg-base-300 rounded-box space-y-2">
                        <div className="font-semibold text-sm">
                          {d.barang.nama} (Belum kembali / bisa dikembalikan: {maxSisa} {d.barang.satuan})
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <div className="flex flex-col gap-1">
                            <label className="text-xs font-medium">Baik / Sisa Utuh</label>
                            <input
                              type="number"
                              min="0"
                              max={maxSisa}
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
                          {!isHabis && (
                            <>
                              <div>
                                <label className="text-xs">Rusak</label>
                                <input
                                  type="number"
                                  min="0"
                                  max={maxSisa}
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
                                  max={maxSisa}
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
                  <div className="form-control">
                    <label className="label"><span className="label-text">Foto Bukti Pengembalian (Opsional)</span></label>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="file-input file-input-bordered file-input-sm w-full"
                      onChange={(e) => setFotoFile(e.target.files?.[0] || null)}
                    />
                  </div>
                  <button type="submit" disabled={busy} className="btn btn-primary btn-sm w-full sm:w-auto">
                    {busy ? 'Menyimpan...' : 'Konfirmasi Pengembalian'}
                  </button>
                </form>
              )}
            </div>
          )}
        </>
      )}

      {showCancelModal && (
        <div className="modal modal-open">
          <div className="modal-box max-w-md space-y-3">
            <h3 className="font-bold text-lg">Batalkan Pengajuan</h3>
            <p className="text-sm text-base-content/70">
              Yakin ingin membatalkan pengajuan peminjaman <strong>{loan?.kode_pinjam}</strong>?
            </p>
            <div className="modal-action">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowCancelModal(false)}>
                Tidak
              </button>
              <button type="button" className="btn btn-error btn-sm" disabled={busy} onClick={handleCancel}>
                {busy ? 'Membatalkan...' : 'Ya, Batalkan'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
