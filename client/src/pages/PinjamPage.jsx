import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { apiFetch } from '../api/client.js';

export default function PinjamPage() {
  const location = useLocation();
  const initialSelected = location.state?.selectedItems || [];

  const [barangList, setBarangList] = useState([]);
  const [items, setItems] = useState(initialSelected);
  const [availMap, setAvailMap] = useState({});
  const [form, setForm] = useState({
    nama_peminjam: '',
    nim_peminjam: '',
    no_wa_peminjam: '',
    kegiatan: '',
    tgl_pinjam_rencana: '',
    tgl_kembali_rencana: '',
    catatan_peminjam: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [created, setCreated] = useState(null);

  useEffect(() => {
    apiFetch('/barang?limit=100')
      .then((res) => setBarangList(res.data))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!form.tgl_pinjam_rencana || !form.tgl_kembali_rencana || items.length === 0) {
      setAvailMap({});
      return;
    }
    if (form.tgl_kembali_rencana < form.tgl_pinjam_rencana) return;

    Promise.all(
      items.map((it) =>
        apiFetch(
          `/barang/${it.barang_id}/ketersediaan?mulai=${form.tgl_pinjam_rencana}&selesai=${form.tgl_kembali_rencana}`
        )
          .then((res) => [it.barang_id, res.data])
          .catch(() => [it.barang_id, null])
      )
    ).then((entries) => {
      setAvailMap(Object.fromEntries(entries));
    });
  }, [form.tgl_pinjam_rencana, form.tgl_kembali_rencana, items]);

  function addBarang(barangIdStr) {
    const id = Number(barangIdStr);
    if (!id || items.some((i) => i.barang_id === id)) return;
    const found = barangList.find((b) => b.id === id);
    if (!found) return;
    setItems([...items, { barang_id: id, nama: found.nama, satuan: found.satuan, qty_diminta: 1 }]);
  }

  function updateQty(barangId, qty) {
    setItems(items.map((i) => (i.barang_id === barangId ? { ...i, qty_diminta: Math.max(1, Number(qty) || 1) } : i)));
  }

  function removeItem(barangId) {
    setItems(items.filter((i) => i.barang_id !== barangId));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (items.length === 0) {
      setError('Pilih minimal 1 barang');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch('/peminjaman', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          items: items.map((i) => ({ barang_id: i.barang_id, qty_diminta: i.qty_diminta })),
        }),
      });
      setCreated(res.data);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  const adminWa = (import.meta.env.VITE_ADMIN_WA || '').replace(/\D/g, '');

  function buildWaLink() {
    if (!created || !adminWa) return null;
    const tglPinjam = new Date(created.tgl_pinjam_rencana).toLocaleDateString('id-ID');
    const tglKembali = new Date(created.tgl_kembali_rencana).toLocaleDateString('id-ID');
    const barangLines = (created.detail || [])
      .map((d) => `- ${d.barang?.nama || 'Barang'}: ${d.qty_diminta} ${d.barang?.satuan || ''}`)
      .join('\n');
    const text = [
      `Halo Admin, saya mengajukan peminjaman barang.`,
      ``,
      `Kode: ${created.kode_pinjam}`,
      `Nama: ${created.nama_peminjam} (${created.nim_peminjam})`,
      `Kegiatan: ${created.kegiatan}`,
      `Tanggal: ${tglPinjam} s/d ${tglKembali}`,
      `Barang:`,
      barangLines || '-',
      ``,
      `Mohon persetujuannya. Terima kasih.`,
    ].join('\n');
    return `https://wa.me/${adminWa}?text=${encodeURIComponent(text)}`;
  }

  if (created) {
    const waLink = buildWaLink();
    const tglPinjam = new Date(created.tgl_pinjam_rencana).toLocaleDateString('id-ID');
    const tglKembali = new Date(created.tgl_kembali_rencana).toLocaleDateString('id-ID');

    return (
      <div className="max-w-2xl mx-auto card bg-base-100 shadow-md p-6 space-y-4">
        <div className="alert alert-success">
          <span>Pengajuan peminjaman berhasil dikirim!</span>
        </div>

        <div className="border border-base-300 rounded-box p-4 space-y-3 bg-base-100">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs text-base-content/60">Bukti Pengajuan Peminjaman</p>
              <h2 className="text-xl font-bold">Struk / Invoice Peminjaman</h2>
            </div>
            <span className="badge badge-warning">MENUNGGU PERSETUJUAN</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm">
            <div><span className="text-base-content/60">Kode Pinjam</span><div className="font-mono font-bold text-primary">{created.kode_pinjam}</div></div>
            <div><span className="text-base-content/60">PIN Akses</span><div className="font-mono font-bold text-primary">{created.pin_akses}</div></div>
            <div><span className="text-base-content/60">Nama</span><div className="font-medium">{created.nama_peminjam} ({created.nim_peminjam})</div></div>
            <div><span className="text-base-content/60">No. WhatsApp</span><div className="font-medium">{created.no_wa_peminjam}</div></div>
            <div className="sm:col-span-2"><span className="text-base-content/60">Kegiatan</span><div className="font-medium">{created.kegiatan}</div></div>
            <div className="sm:col-span-2"><span className="text-base-content/60">Tanggal Rencana</span><div className="font-medium">{tglPinjam} s/d {tglKembali}</div></div>
          </div>

          <div>
            <p className="text-sm text-base-content/60 mb-1">Barang yang diajukan</p>
            <div className="overflow-x-auto">
              <table className="table table-sm">
                <thead>
                  <tr><th>Barang</th><th>Qty</th></tr>
                </thead>
                <tbody>
                  {(created.detail || []).map((d) => (
                    <tr key={d.id || d.barang_id}>
                      <td>{d.barang?.nama || `Barang #${d.barang_id}`}</td>
                      <td>{d.qty_diminta} {d.barang?.satuan || ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="alert alert-warning text-sm py-2">
            <span>Simpan <strong>Kode Pinjam</strong> dan <strong>PIN</strong> ini. Anda akan membutuhkannya untuk melacak status, mencatat ambil barang, dan pengembalian.</span>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {waLink ? (
            <a href={waLink} target="_blank" rel="noreferrer" className="btn btn-success btn-sm">
              Konfirmasi ke WhatsApp Admin
            </a>
          ) : (
            <div className="text-xs text-warning">
              Nomor WhatsApp admin belum diatur. Isi <code>VITE_ADMIN_WA</code> di <code>client/.env</code>.
            </div>
          )}
          <Link
            to={`/lacak?kode=${created.kode_pinjam}&pin=${created.pin_akses}`}
            className="btn btn-primary btn-sm"
          >
            Buka Halaman Lacak
          </Link>
          <Link to="/" className="btn btn-ghost btn-sm">
            Kembali ke Katalog
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Ajukan Peminjaman Barang</h1>
        <Link to="/" className="btn btn-ghost btn-sm">&larr; Katalog</Link>
      </div>

      {error && <div className="alert alert-error text-sm py-2">{error}</div>}

      <form onSubmit={handleSubmit} className="card bg-base-100 shadow-sm p-6 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="form-control">
            <label className="label"><span className="label-text">Nama Peminjam</span></label>
            <input
              className="input input-bordered"
              value={form.nama_peminjam}
              onChange={(e) => setForm({ ...form, nama_peminjam: e.target.value })}
              required
            />
          </div>
          <div className="form-control">
            <label className="label"><span className="label-text">NIM</span></label>
            <input
              className="input input-bordered"
              value={form.nim_peminjam}
              onChange={(e) => setForm({ ...form, nim_peminjam: e.target.value })}
              required
            />
          </div>
          <div className="form-control">
            <label className="label"><span className="label-text">No. WhatsApp</span></label>
            <input
              className="input input-bordered"
              placeholder="08..."
              value={form.no_wa_peminjam}
              onChange={(e) => setForm({ ...form, no_wa_peminjam: e.target.value })}
              required
            />
          </div>
          <div className="form-control">
            <label className="label"><span className="label-text">Nama Kegiatan / Kepanitiaan</span></label>
            <input
              className="input input-bordered"
              value={form.kegiatan}
              onChange={(e) => setForm({ ...form, kegiatan: e.target.value })}
              required
            />
          </div>
          <div className="form-control">
            <label className="label"><span className="label-text">Tanggal Pinjam</span></label>
            <input
              type="date"
              className="input input-bordered"
              value={form.tgl_pinjam_rencana}
              onChange={(e) => setForm({ ...form, tgl_pinjam_rencana: e.target.value })}
              required
            />
          </div>
          <div className="form-control">
            <label className="label"><span className="label-text">Tanggal Kembali</span></label>
            <input
              type="date"
              className="input input-bordered"
              value={form.tgl_kembali_rencana}
              onChange={(e) => setForm({ ...form, tgl_kembali_rencana: e.target.value })}
              required
            />
          </div>
        </div>

        <div className="form-control">
          <label className="label"><span className="label-text">Keperluan / Catatan (Opsional)</span></label>
          <input
            className="input input-bordered"
            value={form.catatan_peminjam}
            onChange={(e) => setForm({ ...form, catatan_peminjam: e.target.value })}
          />
        </div>

        <div className="divider">Daftar Barang</div>

        <div className="flex gap-2">
          <select
            className="select select-bordered flex-1"
            defaultValue=""
            onChange={(e) => {
              addBarang(e.target.value);
              e.target.value = '';
            }}
          >
            <option value="" disabled>+ Tambah barang ke daftar...</option>
            {barangList.map((b) => (
              <option key={b.id} value={b.id}>
                [{b.kode_barang}] {b.nama} (Stok sekre: {b.on_hand} {b.satuan})
              </option>
            ))}
          </select>
        </div>

        {items.length > 0 && (
          <div className="space-y-2">
            {items.map((it) => {
              const av = availMap[it.barang_id];
              const kurang = av && it.qty_diminta > av.available;
              return (
                <div key={it.barang_id} className="flex flex-wrap items-center justify-between gap-2 p-3 bg-base-300 rounded-box">
                  <div>
                    <div className="font-semibold text-sm">{it.nama}</div>
                    {av ? (
                      <div className={`text-xs ${kurang ? 'text-error font-semibold' : 'text-success'}`}>
                        Tersedia pada tanggal tersebut: {av.available} {it.satuan}
                      </div>
                    ) : (
                      <div className="text-xs text-base-content/60">Pilih tanggal untuk cek ketersediaan</div>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min="1"
                      className="input input-bordered input-sm w-20"
                      value={it.qty_diminta}
                      onChange={(e) => updateQty(it.barang_id, e.target.value)}
                    />
                    <span className="text-xs">{it.satuan}</span>
                    <button
                      type="button"
                      className="btn btn-xs btn-error btn-outline"
                      onClick={() => removeItem(it.barang_id)}
                    >
                      Hapus
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <button type="submit" className="btn btn-primary w-full" disabled={submitting}>
          {submitting ? 'Mengirim...' : 'Kirim Pengajuan'}
        </button>
      </form>
    </div>
  );
}
