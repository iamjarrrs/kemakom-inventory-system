import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { apiFetch } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';

export default function AdminDashboardPage() {
  const { user, loading } = useAuth();
  const [stats, setStats] = useState({ totalBarang: 0, totalUnit: 0, totalKategori: 0, antrean: 0 });

  useEffect(() => {
    if (user?.role !== 'ADMIN') return;
    Promise.all([apiFetch('/barang?limit=100'), apiFetch('/kategori'), apiFetch('/peminjaman')])
      .then(([bRes, kRes, pRes]) => {
        const totalUnit = bRes.data.reduce((sum, item) => sum + (item.on_hand || 0), 0);
        const antrean = pRes.data.filter(
          (p) =>
            p.status === 'MENUNGGU' ||
            p.detail?.some((d) => (d.qty_menunggu_verifikasi || 0) > 0)
        ).length;
        setStats({
          totalBarang: bRes.meta?.total ?? bRes.data.length,
          totalUnit,
          totalKategori: kRes.data.length,
          antrean,
        });
      })
      .catch(() => {});
  }, [user]);

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <span className="loading loading-spinner loading-lg"></span>
      </div>
    );
  }

  if (!user || user.role !== 'ADMIN') {
    return <Navigate to="/login" replace />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
        <div>
          <h1 className="text-2xl font-semibold">Ringkasan Inventaris</h1>
          <p className="text-sm text-[#52554E]">
            Operasional sekretariat &bull; {user.nama} ({user.email})
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/admin/barang" className="btn btn-primary btn-sm">
            Kelola Barang
          </Link>
          <Link to="/admin/katalog" className="btn btn-outline btn-sm">
            Lihat Katalog
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="stat bg-base-100 rounded-xl">
          <div className="stat-title text-xs font-medium text-[#767A71]">Jenis Barang Aktif</div>
          <div className="stat-value text-3xl font-semibold text-primary">{stats.totalBarang}</div>
          <div className="stat-desc text-xs text-[#52554E]">{stats.totalKategori} kategori tercatat</div>
        </div>
        <div className="stat bg-base-100 rounded-xl">
          <div className="stat-title text-xs font-medium text-[#767A71]">Total Unit di Sekre</div>
          <div className="stat-value text-3xl font-semibold">{stats.totalUnit}</div>
          <div className="stat-desc text-xs text-[#52554E]">Agregasi buku mutasi stok</div>
        </div>
        <div className="stat bg-base-100 rounded-xl">
          <div className="stat-title text-xs font-medium text-[#767A71]">Antrean Peminjaman</div>
          <div className={`stat-value text-3xl font-semibold ${stats.antrean > 0 ? 'text-amber-600' : ''}`}>
            {stats.antrean}
          </div>
          <div className="stat-desc text-xs text-[#52554E]">Menunggu persetujuan atau verifikasi</div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 card bg-base-100 divide-y">
          <Link to="/admin/peminjaman" className="p-5 flex items-center justify-between gap-4 hover:bg-[#fafaf7] transition-colors rounded-t-xl">
            <div>
              <h2 className="font-semibold text-base">Kelola Peminjaman</h2>
              <p className="text-sm text-[#52554E] mt-0.5">
                Persetujuan pengajuan, pantau barang keluar, dan verifikasi foto kembali
              </p>
            </div>
            <span className="text-sm font-medium text-primary shrink-0">Buka &rarr;</span>
          </Link>

          <Link to="/admin/barang" className="p-5 flex items-center justify-between gap-4 hover:bg-[#fafaf7] transition-colors">
            <div>
              <h2 className="font-semibold text-base">Data Barang & Riwayat Stok</h2>
              <p className="text-sm text-[#52554E] mt-0.5">
                Input barang baru, foto, restock, catat rusak/hilang, dan audit mutasi
              </p>
            </div>
            <span className="text-sm font-medium text-primary shrink-0">Buka &rarr;</span>
          </Link>

          <Link to="/admin/opname" className="p-5 flex items-center justify-between gap-4 hover:bg-[#fafaf7] transition-colors rounded-b-xl">
            <div>
              <h2 className="font-semibold text-base">Hitung Fisik (Stock Opname)</h2>
              <p className="text-sm text-[#52554E] mt-0.5">
                Pencocokan stok fisik vs catatan sistem secara inkremental per kategori
              </p>
            </div>
            <span className="text-sm font-medium text-primary shrink-0">Buka &rarr;</span>
          </Link>
        </div>

        <div className="card bg-base-100 p-5 flex flex-col justify-between gap-4">
          <div>
            <h2 className="font-semibold text-base">Laporan Rekonsiliasi</h2>
            <p className="text-sm text-[#52554E] mt-1">
              Ringkasan akurasi stok, rasio verifikasi transaksi, dan unduh CSV mutasi untuk audit
            </p>
          </div>
          <Link to="/admin/laporan" className="btn btn-outline btn-sm w-full">
            Buka Laporan &rarr;
          </Link>
        </div>
      </div>
    </div>
  );
}
