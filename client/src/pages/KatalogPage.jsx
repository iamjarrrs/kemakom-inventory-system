import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../api/client.js';

export default function KatalogPage() {
  const [items, setItems] = useState([]);
  const [kategoriList, setKategoriList] = useState([]);
  const [q, setQ] = useState('');
  const [kategoriId, setKategoriId] = useState('');
  const [sifat, setSifat] = useState('');
  const [selected, setSelected] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    apiFetch('/kategori')
      .then((res) => setKategoriList(res.data))
      .catch(() => {});
  }, []);

  useEffect(() => {
    setLoading(true);
    const params = new URLSearchParams();
    if (q.trim()) params.set('q', q.trim());
    if (kategoriId) params.set('kategori_id', kategoriId);
    if (sifat) params.set('sifat_barang', sifat);

    apiFetch(`/barang?${params.toString()}`)
      .then((res) => {
        setItems(res.data);
        setError('');
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [q, kategoriId, sifat]);

  function toggleSelect(item) {
    if (selected.some((s) => s.barang_id === item.id)) {
      setSelected(selected.filter((s) => s.barang_id !== item.id));
    } else {
      setSelected([...selected, { barang_id: item.id, nama: item.nama, satuan: item.satuan, qty_diminta: 1 }]);
    }
  }

  function updateItemQty(barangId, delta, maxQty) {
    setSelected((prev) =>
      prev
        .map((s) => {
          if (s.barang_id !== barangId) return s;
          const next = Math.min(maxQty, s.qty_diminta + delta);
          return next <= 0 ? null : { ...s, qty_diminta: next };
        })
        .filter(Boolean)
    );
  }

  return (
    <div className="space-y-6">
      <div className="card bg-base-100 shadow-sm p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-2xl font-semibold">Katalog Inventaris</h1>
            <p className="text-sm text-[#52554E] mt-1">
              Cek foto, stok tersedia, dan status peminjaman barang BEM KEMAKOM
            </p>
          </div>
          <Link
            to="/pinjam"
            state={{ selectedItems: selected }}
            className="btn btn-primary btn-sm"
          >
            Ajukan Pinjam {selected.length > 0 ? `(${selected.length})` : ''}
          </Link>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-4">
          <input
            type="text"
            className="input input-bordered w-full"
            placeholder="Cari nama atau kode"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <select
            className="select select-bordered w-full"
            value={kategoriId}
            onChange={(e) => setKategoriId(e.target.value)}
          >
            <option value="">Semua Kategori</option>
            {kategoriList.map((k) => (
              <option key={k.id} value={k.id}>
                {k.nama}
              </option>
            ))}
          </select>
          <select
            className="select select-bordered w-full"
            value={sifat}
            onChange={(e) => setSifat(e.target.value)}
          >
            <option value="">Semua Jenis</option>
            <option value="ASET_PINJAM">Barang Pinjam (Wajib Kembali)</option>
            <option value="REDUKSI">Barang Reduksi (Habis Pakai)</option>
            <option value="P3K">Persediaan P3K</option>
          </select>
        </div>
      </div>

      {error && (
        <div className="alert alert-error">
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-12">
          <span className="loading loading-spinner loading-lg"></span>
        </div>
      ) : items.length === 0 ? (
        <div className="card bg-base-100 shadow-sm p-10 text-center text-base-content/60">
          Belum ada barang yang sesuai filter.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
          {items.map((item) => {
            const tersedia = item.tersedia_hari_ini ?? item.on_hand;
            const sedangDipinjamSemua = tersedia <= 0 && item.sedang_dipinjam > 0;
            const menungguVerifSemua = tersedia <= 0 && !sedangDipinjamSemua && (item.menunggu_verifikasi ?? 0) > 0;
            const stokHabis = tersedia <= 0 && !sedangDipinjamSemua && !menungguVerifSemua;
            const tidakTersedia = tersedia <= 0;
            const selectedItem = selected.find((s) => s.barang_id === item.id);
            const isSelected = Boolean(selectedItem);

            return (
              <div
                key={item.id}
                className={`card shadow-sm overflow-hidden ${
                  tidakTersedia ? 'bg-base-300/70 opacity-85' : 'bg-base-100'
                }`}
              >
                <figure className="h-44 bg-[#F2F2ED] flex flex-col items-center justify-center gap-2 border-b border-[rgba(24,26,23,0.06)]">
                  {item.foto_url ? (
                    <img
                      src={item.foto_url}
                      alt={item.nama}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <>
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        className="w-7 h-7 text-[#767A71]"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth={1.5}
                      >
                        <path strokeLinecap="round" strokeLinejoin="round" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
                      </svg>
                      <span className="font-mono text-[11px] text-[#767A71]">{item.kode_barang}</span>
                    </>
                  )}
                </figure>
                <div className="card-body p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-mono text-[#767A71] tabular-nums">{item.kode_barang}</p>
                      <h2 className="font-semibold text-base leading-snug">{item.nama}</h2>
                    </div>
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#52554E] shrink-0 pt-0.5">
                      <span
                        className={`w-2 h-2 rounded-full ${
                          item.sifat_barang === 'P3K'
                            ? 'bg-red-600'
                            : item.sifat_barang === 'REDUKSI' || item.sifat_barang === 'HABIS_PAKAI'
                            ? 'bg-amber-500'
                            : 'bg-[#426133]'
                        }`}
                      />
                      {item.sifat_barang === 'P3K'
                        ? 'P3K'
                        : item.sifat_barang === 'REDUKSI' || item.sifat_barang === 'HABIS_PAKAI'
                        ? 'Reduksi'
                        : 'Pinjam'}
                    </span>
                  </div>

                  <p className="text-xs text-base-content/70">{item.kategori?.nama}</p>
                  {item.deskripsi && (
                    <p className="text-sm text-base-content/80 line-clamp-2">{item.deskripsi}</p>
                  )}

                  {item.sedang_dipinjam > 0 && (
                    <p className="text-xs text-warning font-medium">
                      {item.sedang_dipinjam} {item.satuan} sedang dipinjam
                    </p>
                  )}

                  <div className="flex items-center justify-between pt-2 mt-auto border-t border-[var(--kemakom-border)]">
                    <span className="text-sm font-semibold">
                      Tersedia: {tersedia} {item.satuan}
                    </span>
                    {item.catatan_lokasi && (
                      <span className="text-xs text-base-content/60">{item.catatan_lokasi}</span>
                    )}
                  </div>

                  {sedangDipinjamSemua ? (
                    <button
                      type="button"
                      disabled
                      className="btn btn-xs mt-2 w-full bg-neutral-300 text-neutral-600 border-0 cursor-not-allowed"
                    >
                      Sedang Dipinjam
                    </button>
                  ) : menungguVerifSemua ? (
                    <button
                      type="button"
                      disabled
                      className="btn btn-xs mt-2 w-full bg-neutral-300 text-neutral-600 border-0 cursor-not-allowed"
                    >
                      Menunggu Verifikasi Admin
                    </button>
                  ) : stokHabis ? (
                    <button
                      type="button"
                      disabled
                      className="btn btn-xs mt-2 w-full bg-neutral-300 text-neutral-600 border-0 cursor-not-allowed"
                    >
                      Stok Habis
                    </button>
                  ) : isSelected ? (
                    <div className="flex items-center justify-between gap-2 mt-2 bg-base-200 rounded-lg p-1 border border-base-300">
                      <button
                        type="button"
                        onClick={() => updateItemQty(item.id, -1, tersedia)}
                        className="btn btn-xs btn-ghost px-3 font-bold text-base"
                        title="Kurangi jumlah"
                      >
                        &minus;
                      </button>
                      <span className="text-xs font-semibold">
                        {selectedItem.qty_diminta} {item.satuan} dipilih
                      </span>
                      <button
                        type="button"
                        disabled={selectedItem.qty_diminta >= tersedia}
                        onClick={() => updateItemQty(item.id, 1, tersedia)}
                        className="btn btn-xs btn-primary px-3 font-bold text-base"
                        title="Tambah jumlah"
                      >
                        +
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => toggleSelect(item)}
                      className="btn btn-xs mt-2 w-full btn-outline btn-primary"
                    >
                      + Pilih untuk Pinjam
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {selected.length > 0 && (
        <div className="sticky bottom-4 z-40 flex justify-end pointer-events-none pt-2">
          <Link
            to="/pinjam"
            state={{ selectedItems: selected }}
            className="pointer-events-auto btn btn-primary btn-md rounded-lg shadow-md px-5 text-sm font-medium"
          >
            Ajukan Pinjam ({selected.length}) &rarr;
          </Link>
        </div>
      )}
    </div>
  );
}
