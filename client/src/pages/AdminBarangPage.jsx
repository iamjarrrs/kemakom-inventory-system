import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { apiFetch } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';

const JENIS_LABEL = {
  SALDO_AWAL: 'Stok Awal',
  MASUK_BARU: 'Tambah Stok',
  KELUAR_PINJAM: 'Dipinjam',
  KELUAR_PAKAI: 'Diambil (Habis Pakai)',
  MASUK_KEMBALI: 'Dikembalikan',
  RUSAK: 'Rusak',
  HILANG: 'Hilang',
  KOREKSI_OPNAME: 'Penyesuaian Hitung Fisik',
};

const emptyForm = {
  kategori_id: '',
  kode_barang: '',
  nama: '',
  sifat_barang: 'ASET_PINJAM',
  satuan: 'unit',
  stok_awal: 0,
  catatan_lokasi: '',
  deskripsi: '',
  // Khusus P3K
  jenis_obat: '',
  fungsi_indikasi: '',
  bentuk: 'Pcs',
  tgl_kadaluarsa: '',
  keterangan_p3k: 'Tersedia',
};

export default function AdminBarangPage() {
  const { user, loading: authLoading } = useAuth();
  const [items, setItems] = useState([]);
  const [kategoriList, setKategoriList] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [createFoto, setCreateFoto] = useState(null);
  const [showCreate, setShowCreate] = useState(false);
  const [editTarget, setEditTarget] = useState(null);
  const [editForm, setEditForm] = useState(null);
  const [mutasiTarget, setMutasiTarget] = useState(null);
  const [mutasiForm, setMutasiForm] = useState({ jenis: 'MASUK_BARU', qty: 1, catatan: '' });
  const [ledgerTarget, setLedgerTarget] = useState(null);
  const [ledgerRows, setLedgerRows] = useState([]);
  const [showKategoriModal, setShowKategoriModal] = useState(false);
  const [katForm, setKatForm] = useState({ id: null, nama: '', kode_prefix: '' });
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteKategoriTarget, setDeleteKategoriTarget] = useState(null);
  const [menuState, setMenuState] = useState(null); // { barang, top, right }
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function loadData() {
    try {
      const [bRes, kRes] = await Promise.all([
        apiFetch('/barang?limit=100'),
        apiFetch('/kategori'),
      ]);
      setItems(bRes.data);
      setKategoriList(kRes.data);
      if (!form.kategori_id && kRes.data.length > 0) {
        setForm((f) => ({ ...f, kategori_id: String(kRes.data[0].id) }));
      }
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    if (user?.role === 'ADMIN') loadData();
  }, [user]);

  if (authLoading) return <div className="p-8 text-center">Memuat...</div>;
  if (!user || user.role !== 'ADMIN') return <Navigate to="/login" replace />;

  const selectedKat = kategoriList.find((k) => String(k.id) === String(form.kategori_id));
  const isP3K = form.sifat_barang === 'P3K' || selectedKat?.nama?.toUpperCase() === 'P3K';

  function handleKategoriChange(katId) {
    const kat = kategoriList.find((k) => String(k.id) === String(katId));
    const p3k = kat?.nama?.toUpperCase() === 'P3K';
    setForm((f) => ({
      ...f,
      kategori_id: katId,
      sifat_barang: p3k ? 'P3K' : f.sifat_barang === 'P3K' ? 'ASET_PINJAM' : f.sifat_barang,
    }));
  }

  async function handleCreate(e) {
    e.preventDefault();
    setError('');
    setMessage('');

    try {
      let payload;
      if (isP3K) {
        if (!form.fungsi_indikasi.trim()) {
          setError('Fungsi / Indikasi wajib diisi untuk barang P3K');
          return;
        }
        const qtyP3K = form.keterangan_p3k === 'Habis' ? 0 : Number(form.stok_awal) || 0;
        const deskripsiP3K = [
          `Jenis: ${form.jenis_obat.trim()}`,
          `Fungsi/Indikasi: ${form.fungsi_indikasi.trim()}`,
          form.tgl_kadaluarsa.trim() ? `Exp: ${form.tgl_kadaluarsa.trim()}` : null,
          `Ket: ${form.keterangan_p3k}`,
        ]
          .filter(Boolean)
          .join(' | ');

        payload = {
          kategori_id: Number(form.kategori_id),
          nama: form.nama,
          sifat_barang: 'P3K',
          satuan: form.bentuk.toLowerCase(),
          stok_awal: qtyP3K,
          catatan_lokasi: form.catatan_lokasi || null,
          deskripsi: deskripsiP3K,
        };
      } else {
        payload = {
          kategori_id: Number(form.kategori_id),
          kode_barang: form.kode_barang,
          nama: form.nama,
          sifat_barang: form.sifat_barang,
          satuan: form.satuan,
          stok_awal: Number(form.stok_awal) || 0,
          catatan_lokasi: form.catatan_lokasi || null,
          deskripsi: form.deskripsi || null,
        };
      }

      const res = await apiFetch('/barang', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      if (createFoto && res.data?.id) {
        const fd = new FormData();
        fd.append('foto', createFoto);
        await apiFetch(`/barang/${res.data.id}/foto`, { method: 'POST', body: fd });
      }

      setMessage('Barang berhasil ditambahkan');
      setShowCreate(false);
      setCreateFoto(null);
      setForm({ ...emptyForm, kategori_id: kategoriList[0] ? String(kategoriList[0].id) : '' });
      loadData();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleUploadFoto(barangId, file) {
    if (!file) return;
    setError('');
    setMessage('');
    const fd = new FormData();
    fd.append('foto', file);
    try {
      await apiFetch(`/barang/${barangId}/foto`, { method: 'POST', body: fd });
      setMessage('Foto berhasil diunggah');
      loadData();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleSoftDelete() {
    if (!deleteTarget) return;
    setError('');
    setMessage('');
    try {
      await apiFetch(`/barang/${deleteTarget.id}`, { method: 'DELETE' });
      setMessage('Barang dinonaktifkan');
      setDeleteTarget(null);
      loadData();
    } catch (err) {
      setError(err.message);
    }
  }

  function openEdit(barang) {
    setError('');
    setMessage('');
    setEditTarget(barang);
    setEditForm({
      kategori_id: String(barang.kategori_id),
      kode_barang: barang.kode_barang || '',
      nama: barang.nama || '',
      satuan: barang.satuan || 'unit',
      sifat_barang: barang.sifat_barang || 'ASET_PINJAM',
      catatan_lokasi: barang.catatan_lokasi || '',
      deskripsi: barang.deskripsi || '',
    });
  }

  async function handleEditSubmit(e) {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      await apiFetch(`/barang/${editTarget.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          ...editForm,
          kategori_id: Number(editForm.kategori_id),
        }),
      });
      setMessage('Barang berhasil diperbarui');
      setEditTarget(null);
      setEditForm(null);
      loadData();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleMutasiSubmit(e) {
    e.preventDefault();
    setError('');
    try {
      await apiFetch(`/barang/${mutasiTarget.id}/mutasi`, {
        method: 'POST',
        body: JSON.stringify({ ...mutasiForm, qty: Number(mutasiForm.qty) }),
      });
      setMessage('Mutasi stok dicatat');
      setMutasiTarget(null);
      setMutasiForm({ jenis: 'MASUK_BARU', qty: 1, catatan: '' });
      loadData();
    } catch (err) {
      setError(err.message);
    }
  }

  async function openLedger(barang) {
    setLedgerTarget(barang);
    try {
      const res = await apiFetch(`/barang/${barang.id}/mutasi`);
      setLedgerRows(res.data);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleSaveKategori(e) {
    e.preventDefault();
    setError('');
    try {
      if (katForm.id) {
        await apiFetch(`/kategori/${katForm.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ nama: katForm.nama, kode_prefix: katForm.kode_prefix || null }),
        });
        setMessage('Kategori diperbarui');
      } else {
        await apiFetch('/kategori', {
          method: 'POST',
          body: JSON.stringify({ nama: katForm.nama, kode_prefix: katForm.kode_prefix || null }),
        });
        setMessage('Kategori ditambahkan');
      }
      setKatForm({ id: null, nama: '', kode_prefix: '' });
      loadData();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDeleteKategori() {
    if (!deleteKategoriTarget) return;
    setError('');
    setMessage('');
    try {
      await apiFetch(`/kategori/${deleteKategoriTarget.id}`, { method: 'DELETE' });
      setMessage('Kategori dihapus');
      setDeleteKategoriTarget(null);
      loadData();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <Link to="/admin" className="text-sm link link-primary">&larr; Dashboard Admin</Link>
          <h1 className="text-2xl font-bold">Kelola Data Barang & Stok</h1>
        </div>
        <div className="flex gap-2">
          <button className="btn btn-ghost btn-sm text-xs" onClick={() => setShowKategoriModal(true)}>
            Kelola Kategori
          </button>
          <button className="btn btn-primary btn-sm" onClick={() => setShowCreate(!showCreate)}>
            {showCreate ? 'Tutup Form' : '+ Tambah Barang'}
          </button>
        </div>
      </div>

      {message && <div className="alert alert-success py-2 text-sm">{message}</div>}
      {error && <div className="alert alert-error py-2 text-sm">{error}</div>}

      {showCreate && (
        <form onSubmit={handleCreate} className="card bg-base-100 shadow-sm p-5 grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="form-control">
            <label className="label py-1"><span className="label-text text-xs">Kategori</span></label>
            <select
              className="select select-bordered"
              value={form.kategori_id}
              onChange={(e) => handleKategoriChange(e.target.value)}
              required
            >
              {kategoriList.map((k) => (
                <option key={k.id} value={k.id}>{k.nama}</option>
              ))}
            </select>
          </div>

          <div className="form-control">
            <label className="label py-1"><span className="label-text text-xs">Jenis Barang</span></label>
            <select
              className="select select-bordered"
              value={isP3K ? 'P3K' : form.sifat_barang}
              onChange={(e) => setForm({ ...form, sifat_barang: e.target.value })}
            >
              <option value="ASET_PINJAM">Barang Pinjam (Wajib Kembali)</option>
              <option value="REDUKSI">Barang Reduksi (Isi Ulang / Habis Pakai)</option>
              <option value="P3K">Persediaan P3K (Obat / Medis)</option>
            </select>
          </div>

          {isP3K ? (
            <>
              <div className="form-control">
                <label className="label py-1"><span className="label-text text-xs">Nama Obat *</span></label>
                <input
                  className="input input-bordered"
                  placeholder="Contoh: Betadine"
                  value={form.nama}
                  onChange={(e) => setForm({ ...form, nama: e.target.value })}
                  required
                />
              </div>
              <div className="form-control">
                <label className="label py-1"><span className="label-text text-xs">Jenis Obat *</span></label>
                <input
                  className="input input-bordered"
                  placeholder="Contoh: Antiseptik / Analgesik"
                  value={form.jenis_obat}
                  onChange={(e) => setForm({ ...form, jenis_obat: e.target.value })}
                  required
                />
              </div>
              <div className="form-control md:col-span-2">
                <label className="label py-1"><span className="label-text text-xs">Fungsi / Indikasi *</span></label>
                <input
                  className="input input-bordered"
                  placeholder="Contoh: Obat luka luar / disinfektan"
                  value={form.fungsi_indikasi}
                  onChange={(e) => setForm({ ...form, fungsi_indikasi: e.target.value })}
                  required
                />
              </div>
              <div className="form-control">
                <label className="label py-1"><span className="label-text text-xs">Bentuk *</span></label>
                <select
                  className="select select-bordered"
                  value={form.bentuk}
                  onChange={(e) => setForm({ ...form, bentuk: e.target.value })}
                >
                  <option value="Cairan">Cairan</option>
                  <option value="Gulung">Gulung</option>
                  <option value="Pcs">Pcs</option>
                  <option value="Salep">Salep</option>
                  <option value="Tablet">Tablet</option>
                  <option value="Kapsul">Kapsul</option>
                </select>
              </div>
              <div className="form-control">
                <label className="label py-1"><span className="label-text text-xs">Keterangan</span></label>
                <select
                  className="select select-bordered"
                  value={form.keterangan_p3k}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      keterangan_p3k: e.target.value,
                      stok_awal: e.target.value === 'Habis' ? 0 : form.stok_awal,
                    })
                  }
                >
                  <option value="Tersedia">Tersedia</option>
                  <option value="Habis">Habis</option>
                </select>
              </div>
              <div className="form-control">
                <label className="label py-1"><span className="label-text text-xs">Jumlah</span></label>
                <input
                  type="number"
                  min="0"
                  className="input input-bordered"
                  value={form.keterangan_p3k === 'Habis' ? 0 : form.stok_awal}
                  disabled={form.keterangan_p3k === 'Habis'}
                  onChange={(e) => setForm({ ...form, stok_awal: e.target.value })}
                />
              </div>
              <div className="form-control">
                <label className="label py-1"><span className="label-text text-xs">Tanggal Kadaluarsa</span></label>
                <input
                  type="text"
                  className="input input-bordered"
                  placeholder="Contoh: 10/2027 atau 2026"
                  value={form.tgl_kadaluarsa}
                  onChange={(e) => setForm({ ...form, tgl_kadaluarsa: e.target.value })}
                />
              </div>
            </>
          ) : (
            <>
              <div className="form-control">
                <label className="label py-1"><span className="label-text text-xs">Kode Barang *</span></label>
                <input
                  className="input input-bordered"
                  placeholder="Contoh: PE-P-001-PRNT"
                  value={form.kode_barang}
                  onChange={(e) => setForm({ ...form, kode_barang: e.target.value })}
                  required
                />
              </div>
              <div className="form-control">
                <label className="label py-1"><span className="label-text text-xs">Nama Barang *</span></label>
                <input
                  className="input input-bordered"
                  placeholder="Nama barang"
                  value={form.nama}
                  onChange={(e) => setForm({ ...form, nama: e.target.value })}
                  required
                />
              </div>
              <div className="form-control">
                <label className="label py-1"><span className="label-text text-xs">Satuan</span></label>
                <input
                  className="input input-bordered"
                  placeholder="unit, pcs, rim"
                  value={form.satuan}
                  onChange={(e) => setForm({ ...form, satuan: e.target.value })}
                  required
                />
              </div>
              <div className="form-control">
                <label className="label py-1"><span className="label-text text-xs">Stok Awal</span></label>
                <input
                  type="number"
                  min="0"
                  className="input input-bordered"
                  value={form.stok_awal}
                  onChange={(e) => setForm({ ...form, stok_awal: e.target.value })}
                />
              </div>
              <div className="form-control">
                <label className="label py-1"><span className="label-text text-xs">Catatan Lokasi</span></label>
                <input
                  className="input input-bordered"
                  placeholder="Lemari sekre kiri"
                  value={form.catatan_lokasi}
                  onChange={(e) => setForm({ ...form, catatan_lokasi: e.target.value })}
                />
              </div>
              <div className="form-control md:col-span-2">
                <label className="label py-1"><span className="label-text text-xs">Deskripsi / Info Tambahan</span></label>
                <input
                  className="input input-bordered"
                  placeholder="Deskripsi barang"
                  value={form.deskripsi}
                  onChange={(e) => setForm({ ...form, deskripsi: e.target.value })}
                />
              </div>
            </>
          )}

          <div className="form-control md:col-span-2">
            <label className="label py-1"><span className="label-text text-xs">Foto Barang</span></label>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="file-input file-input-bordered w-full"
              onChange={(e) => setCreateFoto(e.target.files?.[0] || null)}
            />
          </div>

          <button type="submit" className="btn btn-primary md:col-span-3 mt-2">
            Simpan Barang
          </button>
        </form>
      )}

      <div className="card bg-base-100 shadow-sm overflow-x-auto">
        <table className="table table-md">
          <thead>
            <tr>
              <th>Foto</th>
              <th>Kode & Nama</th>
              <th>Kategori / Jenis</th>
              <th>Jumlah Barang</th>
              <th>Jumlah Terkini</th>
              <th className="text-right">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {items.map((b) => (
              <tr key={b.id}>
                <td>
                  {b.foto_url ? (
                    <img src={b.foto_url} alt={b.nama} className="w-12 h-12 object-cover rounded" />
                  ) : (
                    <div className="w-12 h-12 bg-base-300 rounded flex items-center justify-center text-[10px]">
                      Kosong
                    </div>
                  )}
                </td>
                <td>
                  <div className="font-mono text-xs text-base-content/60">{b.kode_barang}</div>
                  <div className="font-semibold">{b.nama}</div>
                </td>
                <td>
                  <div className="flex flex-col items-start gap-1.5">
                    <span className="text-xs font-medium text-base-content/80 whitespace-nowrap">
                      {b.kategori?.nama}
                    </span>
                    <span
                      className={`badge badge-xs ${
                        b.sifat_barang === 'P3K'
                          ? 'badge-error'
                          : b.sifat_barang === 'REDUKSI' || b.sifat_barang === 'HABIS_PAKAI'
                          ? 'badge-warning'
                          : 'badge-info'
                      }`}
                    >
                      {b.sifat_barang === 'P3K'
                        ? 'P3K'
                        : b.sifat_barang === 'REDUKSI' || b.sifat_barang === 'HABIS_PAKAI'
                        ? 'Barang Reduksi'
                        : 'Barang Pinjam'}
                    </span>
                  </div>
                </td>
                <td className="font-semibold whitespace-nowrap">
                  {b.dimiliki ?? b.on_hand} {b.satuan}
                </td>
                <td className="font-bold whitespace-nowrap">
                  {b.on_hand} {b.satuan}
                </td>
                <td className="text-right whitespace-nowrap">
                  <div className="inline-flex items-center gap-1.5">
                    <button className="btn btn-xs btn-info btn-outline" onClick={() => setMutasiTarget(b)}>
                      Mutasi
                    </button>
                    <button className="btn btn-xs btn-ghost border border-base-300" onClick={() => openLedger(b)}>
                      Riwayat Stok
                    </button>
                    <button
                      type="button"
                      className="btn btn-xs btn-ghost border border-base-300 px-2"
                      title="Aksi lainnya"
                      onClick={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect();
                        const openUp = rect.bottom + 130 > window.innerHeight;
                        setMenuState({
                          barang: b,
                          top: openUp ? rect.top - 122 : rect.bottom + 6,
                          right: Math.max(12, window.innerWidth - rect.right),
                        });
                      }}
                    >
                      &#8943;
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {menuState && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setMenuState(null)} />
          <ul
            style={{ top: menuState.top, right: menuState.right }}
            className="fixed z-50 menu p-1.5 shadow-lg bg-base-100 rounded-box w-40 border border-base-300 text-sm"
          >
            <li>
              <button
                type="button"
                onClick={() => {
                  const target = menuState.barang;
                  setMenuState(null);
                  openEdit(target);
                }}
              >
                Ubah Barang
              </button>
            </li>
            <li>
              <label className="cursor-pointer">
                Ganti Foto
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    const id = menuState.barang.id;
                    setMenuState(null);
                    handleUploadFoto(id, file);
                  }}
                />
              </label>
            </li>
            <li>
              <button
                type="button"
                className="text-error"
                onClick={() => {
                  const target = menuState.barang;
                  setMenuState(null);
                  setError('');
                  setMessage('');
                  setDeleteTarget(target);
                }}
              >
                Hapus
              </button>
            </li>
          </ul>
        </>
      )}

      {editTarget && editForm && (
        <div className="modal modal-open">
          <div className="modal-box max-w-2xl">
            <h3 className="font-bold text-lg">Ubah Barang: {editTarget.kode_barang}</h3>
            <form onSubmit={handleEditSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-3">
              <div className="form-control">
                <label className="label py-1"><span className="label-text text-xs">Kategori</span></label>
                <select className="select select-bordered" value={editForm.kategori_id} onChange={(e) => setEditForm({ ...editForm, kategori_id: e.target.value })}>
                  {kategoriList.map((k) => <option key={k.id} value={k.id}>{k.nama}</option>)}
                </select>
              </div>
              <div className="form-control">
                <label className="label py-1"><span className="label-text text-xs">Kode Barang</span></label>
                <input className="input input-bordered" value={editForm.kode_barang} onChange={(e) => setEditForm({ ...editForm, kode_barang: e.target.value })} />
              </div>
              <div className="form-control md:col-span-2">
                <label className="label py-1"><span className="label-text text-xs">Nama</span></label>
                <input className="input input-bordered" value={editForm.nama} onChange={(e) => setEditForm({ ...editForm, nama: e.target.value })} required />
              </div>
              <div className="form-control">
                <label className="label py-1"><span className="label-text text-xs">Sifat</span></label>
                <select className="select select-bordered" value={editForm.sifat_barang} onChange={(e) => setEditForm({ ...editForm, sifat_barang: e.target.value })}>
                  <option value="ASET_PINJAM">Barang Pinjam (Wajib Kembali)</option>
                  <option value="REDUKSI">Barang Reduksi (Habis Pakai)</option>
                  <option value="P3K">Persediaan P3K (Obat / Medis)</option>
                </select>
              </div>
              <div className="form-control">
                <label className="label py-1"><span className="label-text text-xs">Satuan</span></label>
                <input className="input input-bordered" value={editForm.satuan} onChange={(e) => setEditForm({ ...editForm, satuan: e.target.value })} />
              </div>
              <div className="form-control md:col-span-2">
                <label className="label py-1"><span className="label-text text-xs">Catatan Lokasi</span></label>
                <input className="input input-bordered" value={editForm.catatan_lokasi} onChange={(e) => setEditForm({ ...editForm, catatan_lokasi: e.target.value })} />
              </div>
              <div className="form-control md:col-span-2">
                <label className="label py-1"><span className="label-text text-xs">Deskripsi</span></label>
                <textarea className="textarea textarea-bordered" value={editForm.deskripsi} onChange={(e) => setEditForm({ ...editForm, deskripsi: e.target.value })} />
              </div>
              <div className="modal-action md:col-span-2">
                <button type="button" className="btn btn-ghost" onClick={() => { setEditTarget(null); setEditForm(null); }}>Batal</button>
                <button type="submit" className="btn btn-primary">Simpan Perubahan</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {mutasiTarget && (
        <div className="modal modal-open">
          <div className="modal-box">
            <h3 className="font-bold text-lg">Mutasi Manual: {mutasiTarget.nama}</h3>
            <form onSubmit={handleMutasiSubmit} className="space-y-3 mt-3">
              <select
                className="select select-bordered w-full"
                value={mutasiForm.jenis}
                onChange={(e) => setMutasiForm({ ...mutasiForm, jenis: e.target.value })}
              >
                <option value="MASUK_BARU">Tambah Stok (Restock / Selesai Perbaikan)</option>
                <option value="RUSAK">Catat Barang Rusak (Di Gudang)</option>
                <option value="HILANG">Catat Barang Hilang (Di Gudang)</option>
              </select>
              <input
                type="number"
                min="1"
                className="input input-bordered w-full"
                value={mutasiForm.qty}
                onChange={(e) => setMutasiForm({ ...mutasiForm, qty: e.target.value })}
                required
              />
              <input
                className="input input-bordered w-full"
                placeholder="Catatan wajib diisi"
                value={mutasiForm.catatan}
                onChange={(e) => setMutasiForm({ ...mutasiForm, catatan: e.target.value })}
                required
              />
              <div className="modal-action">
                <button type="button" className="btn btn-ghost" onClick={() => setMutasiTarget(null)}>
                  Batal
                </button>
                <button type="submit" className="btn btn-primary">Simpan Mutasi</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {ledgerTarget && (
        <div className="modal modal-open">
          <div className="modal-box max-w-2xl">
            <h3 className="font-bold text-lg">Riwayat Perubahan Stok: {ledgerTarget.nama}</h3>
            <div className="overflow-x-auto mt-3 max-h-80">
              <table className="table table-xs">
                <thead>
                  <tr>
                    <th>Waktu</th>
                    <th>Keterangan</th>
                    <th>Perubahan</th>
                    <th>Catatan</th>
                    <th>Oleh</th>
                  </tr>
                </thead>
                <tbody>
                  {ledgerRows.map((r) => (
                    <tr key={r.id}>
                      <td>{new Date(r.created_at).toLocaleString('id-ID')}</td>
                      <td>{JENIS_LABEL[r.jenis] || r.jenis}</td>
                      <td className={r.qty_delta > 0 ? 'text-success font-bold' : 'text-error font-bold'}>
                        {r.qty_delta > 0 ? `+${r.qty_delta}` : r.qty_delta}
                      </td>
                      <td>{r.catatan || '-'}</td>
                      <td>{r.aktor_nama || r.user?.nama || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="modal-action">
              <button className="btn" onClick={() => setLedgerTarget(null)}>Tutup</button>
            </div>
          </div>
        </div>
      )}

      {showKategoriModal && (
        <div className="modal modal-open">
          <div className="modal-box max-w-lg space-y-4">
            <h3 className="font-bold text-lg">Kelola Kategori Barang</h3>
            <form onSubmit={handleSaveKategori} className="flex flex-wrap gap-2">
              <input
                className="input input-bordered input-sm flex-1"
                placeholder="Nama kategori"
                value={katForm.nama}
                onChange={(e) => setKatForm({ ...katForm, nama: e.target.value })}
                required
              />
              <input
                className="input input-bordered input-sm w-24"
                placeholder="Prefix (PE)"
                value={katForm.kode_prefix}
                onChange={(e) => setKatForm({ ...katForm, kode_prefix: e.target.value })}
              />
              <button type="submit" className="btn btn-primary btn-sm">
                {katForm.id ? 'Simpan' : 'Tambah'}
              </button>
              {katForm.id && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setKatForm({ id: null, nama: '', kode_prefix: '' })}
                >
                  Batal
                </button>
              )}
            </form>

            <div className="overflow-x-auto max-h-64">
              <table className="table table-xs">
                <thead>
                  <tr>
                    <th>Kategori</th>
                    <th>Prefix</th>
                    <th>Barang</th>
                    <th>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {kategoriList.map((k) => (
                    <tr key={k.id}>
                      <td className="font-medium">{k.nama}</td>
                      <td>{k.kode_prefix || '-'}</td>
                      <td>{k._count?.barang ?? 0}</td>
                      <td className="space-x-1">
                        <button
                          className="btn btn-xs btn-ghost"
                          onClick={() =>
                            setKatForm({ id: k.id, nama: k.nama, kode_prefix: k.kode_prefix || '' })
                          }
                        >
                          Ubah
                        </button>
                        <button
                          className="btn btn-xs btn-error btn-outline"
                          onClick={() => { setError(''); setMessage(''); setDeleteKategoriTarget(k); }}
                        >
                          Hapus
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="modal-action">
              <button className="btn btn-sm" onClick={() => setShowKategoriModal(false)}>Tutup</button>
            </div>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="modal modal-open">
          <div className="modal-box max-w-md space-y-3">
            <h3 className="font-bold text-lg">Nonaktifkan Barang</h3>
            <p className="text-sm">Yakin ingin menonaktifkan barang <strong>{deleteTarget.nama}</strong>? Barang tidak akan dihapus permanen, hanya dinonaktifkan dari daftar aktif.</p>
            <div className="modal-action">
              <button className="btn btn-ghost" onClick={() => setDeleteTarget(null)}>Batal</button>
              <button className="btn btn-error" onClick={handleSoftDelete}>Ya, Nonaktifkan</button>
            </div>
          </div>
        </div>
      )}

      {deleteKategoriTarget && (
        <div className="modal modal-open">
          <div className="modal-box max-w-md space-y-3">
            <h3 className="font-bold text-lg">Hapus Kategori</h3>
            <p className="text-sm">Yakin ingin menghapus kategori <strong>{deleteKategoriTarget.nama}</strong>?</p>
            <div className="modal-action">
              <button className="btn btn-ghost" onClick={() => setDeleteKategoriTarget(null)}>Batal</button>
              <button className="btn btn-error" onClick={handleDeleteKategori}>Ya, Hapus</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
