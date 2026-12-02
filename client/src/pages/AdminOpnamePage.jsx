import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { apiFetch } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';

export default function AdminOpnamePage() {
  const { user, loading: authLoading } = useAuth();
  const [sessions, setSessions] = useState([]);
  const [kategoriList, setKategoriList] = useState([]);
  const [newForm, setNewForm] = useState({ judul: '', kategori_id: '' });

  const [activeSesi, setActiveSesi] = useState(null);
  const [inputs, setInputs] = useState({});
  const [filterGrid, setFilterGrid] = useState('ALL');
  const [laporanModal, setLaporanModal] = useState(null);
  const [showFinalisasiModal, setShowFinalisasiModal] = useState(false);

  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function loadSessions() {
    try {
      const [sRes, kRes] = await Promise.all([apiFetch('/opname'), apiFetch('/kategori')]);
      setSessions(sRes.data);
      setKategoriList(kRes.data);
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    if (user?.role === 'ADMIN') loadSessions();
  }, [user]);

  if (authLoading) return <div className="p-8 text-center">Memuat...</div>;
  if (!user || user.role !== 'ADMIN') return <Navigate to="/login" replace />;

  async function openSession(id) {
    setError('');
    setMessage('');
    try {
      const res = await apiFetch(`/opname/${id}`);
      setActiveSesi(res.data);

      // Jangan prefill dengan stok sistem: itu bias hitung fisik.
      // Hitungan lama dipertahankan; item baru dibiarkan kosong.
      const init = {};
      for (const d of res.data.detail) {
        init[d.barang_id] = {
          qty_fisik: d.qty_fisik ?? '',
          qty_fisik_rusak: d.qty_fisik_rusak ?? 0,
          alasan_selisih: d.alasan_selisih || '',
        };
      }
      setInputs(init);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleCreateSesi(e) {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      const res = await apiFetch('/opname', {
        method: 'POST',
        body: JSON.stringify({
          judul: newForm.judul,
          kategori_id: newForm.kategori_id ? Number(newForm.kategori_id) : null,
        }),
      });
      setNewForm({ judul: '', kategori_id: '' });
      setMessage('Sesi hitung fisik dibuat');
      await loadSessions();
      await openSession(res.data.id);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleSaveItem(detail) {
    const val = inputs[detail.barang_id] || {};
    setError('');
    setMessage('');
    if (val.qty_fisik === '' || val.qty_fisik == null) {
      setError('Isi jumlah fisik terlebih dahulu');
      return;
    }
    try {
      await apiFetch(`/opname/${activeSesi.id}/item/${detail.barang_id}`, {
        method: 'PUT',
        body: JSON.stringify({
          qty_fisik: Number(val.qty_fisik ?? 0),
          qty_fisik_rusak: Number(val.qty_fisik_rusak ?? 0),
          alasan_selisih: val.alasan_selisih || null,
        }),
      });
      setMessage(`Hitungan "${detail.barang.nama}" tersimpan`);
      await openSession(activeSesi.id);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleFinalisasi() {
    setError('');
    try {
      await apiFetch(`/opname/${activeSesi.id}/finalisasi`, { method: 'POST' });
      setShowFinalisasiModal(false);
      setMessage('Sesi hitung fisik selesai difinalisasi');
      await openSession(activeSesi.id);
      loadSessions();
    } catch (err) {
      setError(err.message);
    }
  }

  async function openLaporan(sesiId) {
    setError('');
    try {
      const res = await apiFetch(`/opname/${sesiId}/laporan`);
      setLaporanModal(res.data);
    } catch (err) {
      setError(err.message);
    }
  }

  function downloadCsvLaporan() {
    if (!laporanModal) return;
    const rows = [
      ['Kode Barang', 'Nama Barang', 'Satuan', 'Stok Sistem', 'Stok Fisik', 'Selisih', 'Rusak Ditemukan', 'Alasan'],
      ...laporanModal.daftar_selisih.map((r) => [
        r.kode_barang,
        r.nama,
        r.satuan,
        r.qty_sistem_snapshot,
        r.qty_fisik,
        r.selisih,
        r.qty_fisik_rusak,
        r.alasan_selisih || '',
      ]),
    ];
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `laporan-hitung-fisik-${laporanModal.sesi.id}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  // Filter grid item saat sesi aktif dibuka
  const filteredDetail = activeSesi
    ? activeSesi.detail.filter((d) => {
        if (filterGrid === 'BELUM') return d.qty_sistem_snapshot === null;
        if (filterGrid === 'SUDAH') return d.qty_sistem_snapshot !== null;
        if (filterGrid === 'SELISIH') return d.selisih !== null && d.selisih !== 0;
        return true;
      })
    : [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <Link to="/admin" className="text-sm link link-primary">&larr; Dashboard Admin</Link>
          <h1 className="text-2xl font-bold">Hitung Fisik (Stock Opname)</h1>
        </div>
        {activeSesi && (
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => {
              setActiveSesi(null);
              loadSessions();
            }}
          >
            &larr; Daftar Sesi
          </button>
        )}
      </div>

      {message && <div className="alert alert-success py-2 text-sm">{message}</div>}
      {error && <div className="alert alert-error py-2 text-sm">{error}</div>}

      {!activeSesi ? (
        <>
          <form onSubmit={handleCreateSesi} className="card bg-base-100 shadow-sm p-5 grid grid-cols-1 md:grid-cols-3 gap-3">
            <input
              className="input input-bordered"
              placeholder="Judul sesi (mis. Hitung Fisik Awal Des)"
              value={newForm.judul}
              onChange={(e) => setNewForm({ ...newForm, judul: e.target.value })}
              required
            />
            <select
              className="select select-bordered"
              value={newForm.kategori_id}
              onChange={(e) => setNewForm({ ...newForm, kategori_id: e.target.value })}
            >
              <option value="">Semua Kategori</option>
              {kategoriList.map((k) => (
                <option key={k.id} value={k.id}>{k.nama}</option>
              ))}
            </select>
            <button type="submit" className="btn btn-primary">
              + Buat Sesi Hitung Fisik
            </button>
          </form>

          <div className="space-y-3">
            {sessions.length === 0 ? (
              <div className="card bg-base-100 p-8 text-center text-base-content/60">
                Belum ada sesi hitung fisik.
              </div>
            ) : (
              sessions.map((s) => (
                <div key={s.id} className="card bg-base-100 shadow-sm p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="font-bold text-lg">{s.judul}</h2>
                      <span className={`badge badge-sm ${s.status === 'SELESAI' ? 'badge-success' : 'badge-warning'}`}>
                        {s.status}
                      </span>
                    </div>
                    <p className="text-xs text-base-content/70">
                      Lingkup: {s.kategori?.nama || 'Semua Kategori'} &bull; Terhitung: {s.dihitung}/{s.total_item} barang &bull; Selisih: {s.berselisih}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button className="btn btn-sm btn-primary" onClick={() => openSession(s.id)}>
                      Buka Grid
                    </button>
                    <button className="btn btn-sm btn-outline" onClick={() => openLaporan(s.id)}>
                      Laporan
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </>
      ) : (
        <div className="space-y-4">
          <div className="card bg-base-100 shadow-sm p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-bold text-xl">{activeSesi.judul}</h2>
                <span className={`badge ${activeSesi.status === 'SELESAI' ? 'badge-success' : 'badge-warning'}`}>
                  {activeSesi.status}
                </span>
              </div>
              <p className="text-xs text-base-content/70">
                Terhitung: {activeSesi.detail.filter((d) => d.qty_sistem_snapshot !== null).length} / {activeSesi.detail.length} item (bisa dicicil tanpa mengunci peminjaman)
              </p>
            </div>
            <div className="flex gap-2">
              <button className="btn btn-sm btn-outline" onClick={() => openLaporan(activeSesi.id)}>
                Laporan Selisih
              </button>
              {activeSesi.status === 'DRAFT' && (
                <button className="btn btn-sm btn-success" onClick={() => setShowFinalisasiModal(true)}>
                  Finalisasi Sesi
                </button>
              )}
            </div>
          </div>

          <div className="tabs tabs-boxed w-fit">
            {[
              ['ALL', 'Semua'],
              ['BELUM', 'Belum Dihitung'],
              ['SUDAH', 'Sudah Dihitung'],
              ['SELISIH', 'Ada Selisih'],
            ].map(([k, lbl]) => (
              <button
                key={k}
                className={`tab tab-sm ${filterGrid === k ? 'tab-active' : ''}`}
                onClick={() => setFilterGrid(k)}
              >
                {lbl}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredDetail.map((d) => {
              const sudah = d.qty_sistem_snapshot !== null;
              const val = inputs[d.barang_id] || {};
              const previewSelisih =
                sudah && val.qty_fisik !== '' && val.qty_fisik != null
                  ? Number(val.qty_fisik) - d.qty_sistem_snapshot
                  : null;
              const isDraft = activeSesi.status === 'DRAFT';

              return (
                <div
                  key={d.id}
                  className={`card bg-base-100 shadow-sm overflow-hidden border ${
                    sudah
                      ? d.selisih === 0
                        ? 'border-success/50'
                        : 'border-warning'
                      : 'border-[var(--kemakom-border)]'
                  }`}
                >
                  <figure className="h-36 bg-base-300 flex items-center justify-center">
                    {d.barang.foto_url ? (
                      <img src={d.barang.foto_url} alt={d.barang.nama} className="w-full h-full object-cover" />
                    ) : (
                      <span className="text-xs text-base-content/50">Belum ada foto</span>
                    )}
                  </figure>
                  <div className="card-body p-4 space-y-2">
                    <div>
                      <p className="font-mono text-xs text-base-content/60">{d.barang.kode_barang}</p>
                      <h3 className="font-bold text-base">{d.barang.nama}</h3>
                      <p className="text-xs text-base-content/60">
                        {d.barang.kategori?.nama} {d.barang.catatan_lokasi ? `• ${d.barang.catatan_lokasi}` : ''}
                      </p>
                    </div>

                    <div className="text-xs bg-base-300 p-2 rounded space-y-1">
                      <div className="flex justify-between">
                        <span>Dimiliki</span>
                        <span className="font-semibold">{d.dimiliki ?? d.on_hand_sekarang} {d.barang.satuan}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Stok Terkini</span>
                        <span className="font-semibold">{d.on_hand_sekarang} {d.barang.satuan}</span>
                      </div>
                      {sudah && (
                        <div className="flex justify-between text-base-content/70">
                          <span>Snapshot Saat Dihitung</span>
                          <span className="font-semibold">{d.qty_sistem_snapshot} {d.barang.satuan}</span>
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[11px] font-medium">Fisik Layak</label>
                        <input
                          type="number"
                          min="0"
                          disabled={!isDraft}
                          className="input input-bordered input-sm w-full"
                          placeholder={sudah ? String(d.qty_fisik) : 'Isi hasil hitung'}
                          value={val.qty_fisik ?? ''}
                          onChange={(e) =>
                            setInputs({
                              ...inputs,
                              [d.barang_id]: { ...val, qty_fisik: e.target.value },
                            })
                          }
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-medium">Rusak Ditemukan</label>
                        <input
                          type="number"
                          min="0"
                          disabled={!isDraft}
                          className="input input-bordered input-sm w-full"
                          value={val.qty_fisik_rusak ?? 0}
                          onChange={(e) =>
                            setInputs({
                              ...inputs,
                              [d.barang_id]: { ...val, qty_fisik_rusak: e.target.value },
                            })
                          }
                        />
                      </div>
                    </div>

                    {previewSelisih != null && previewSelisih !== 0 && (
                      <div>
                        <label className="text-[11px] font-medium text-warning">
                          Alasan Selisih ({previewSelisih > 0 ? `+${previewSelisih}` : previewSelisih}) *
                        </label>
                        <input
                          className="input input-bordered input-sm w-full"
                          placeholder="Wajib diisi bila selisih"
                          disabled={!isDraft}
                          value={val.alasan_selisih || ''}
                          onChange={(e) =>
                            setInputs({
                              ...inputs,
                              [d.barang_id]: { ...val, alasan_selisih: e.target.value },
                            })
                          }
                        />
                      </div>
                    )}

                    {isDraft && (
                      <button
                        type="button"
                        onClick={() => handleSaveItem(d)}
                        className={`btn btn-xs w-full ${sudah ? 'btn-outline btn-success' : 'btn-primary'}`}
                      >
                        {sudah ? 'Perbarui Hitungan' : 'Simpan Hitungan'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {laporanModal && (
        <div className="modal modal-open">
          <div className="modal-box max-w-3xl space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-bold text-lg">Laporan Selisih: {laporanModal.sesi.judul}</h3>
                <p className="text-xs text-base-content/60">
                  Lingkup: {laporanModal.sesi.kategori} &bull; Status: {laporanModal.sesi.status === "SELESAI" ? "Selesai" : laporanModal.sesi.status === "DRAFT" ? "Draf" : laporanModal.sesi.status}
                </p>
              </div>
              <button onClick={downloadCsvLaporan} className="btn btn-xs btn-outline">
                Export CSV
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
              <div className="bg-base-300 p-2 rounded">
                <div className="text-xs text-base-content/60">Cakupan</div>
                <div className="font-bold">{laporanModal.ringkasan.dihitung}/{laporanModal.ringkasan.total_item} ({laporanModal.ringkasan.coverage_persen}%)</div>
              </div>
              <div className="bg-base-300 p-2 rounded">
                <div className="text-xs text-base-content/60">Akurasi Item</div>
                <div className="font-bold text-success">{laporanModal.ringkasan.akurasi_item_persen}%</div>
              </div>
              <div className="bg-base-300 p-2 rounded">
                <div className="text-xs text-base-content/60">Item Selisih</div>
                <div className="font-bold text-warning">{laporanModal.ringkasan.item_selisih}</div>
              </div>
              <div className="bg-base-300 p-2 rounded">
                <div className="text-xs text-base-content/60">Selisih Unit Net</div>
                <div className="font-bold">{laporanModal.ringkasan.selisih_unit_net}</div>
              </div>
            </div>

            {laporanModal.daftar_selisih.length === 0 ? (
              <p className="text-sm text-success">Semua item yang sudah dihitung cocok dengan catatan sistem.</p>
            ) : (
              <div className="overflow-x-auto max-h-72">
                <table className="table table-xs">
                  <thead>
                    <tr>
                      <th>Barang</th>
                      <th>Sistem</th>
                      <th>Fisik</th>
                      <th>Selisih</th>
                      <th>Rusak</th>
                      <th>Alasan</th>
                    </tr>
                  </thead>
                  <tbody>
                    {laporanModal.daftar_selisih.map((r) => (
                      <tr key={r.barang_id}>
                        <td>{r.nama}</td>
                        <td>{r.qty_sistem_snapshot}</td>
                        <td>{r.qty_fisik}</td>
                        <td className="font-bold text-warning">{r.selisih > 0 ? `+${r.selisih}` : r.selisih}</td>
                        <td>{r.qty_fisik_rusak}</td>
                        <td>{r.alasan_selisih}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="modal-action">
              <button className="btn btn-sm" onClick={() => setLaporanModal(null)}>Tutup</button>
            </div>
          </div>
        </div>
      )}

      {showFinalisasiModal && (
        <div className="modal modal-open">
          <div className="modal-box max-w-md space-y-3">
            <h3 className="font-bold text-lg">Finalisasi Sesi Hitung Fisik</h3>
            <p className="text-sm text-base-content/70">
              Yakin ingin menutup dan memfinalisasi sesi <strong>{activeSesi?.judul}</strong>? Setelah difinalisasi, hitungan tidak dapat diubah lagi.
            </p>
            <div className="modal-action">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowFinalisasiModal(false)}>
                Batal
              </button>
              <button type="button" className="btn btn-primary btn-sm" onClick={handleFinalisasi}>
                Ya, Finalisasi
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
