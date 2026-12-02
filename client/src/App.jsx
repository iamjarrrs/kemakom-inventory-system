import { useState } from 'react';
import { Link, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import KatalogPage from './pages/KatalogPage.jsx';
import LoginPage from './pages/LoginPage.jsx';
import AdminDashboardPage from './pages/AdminDashboardPage.jsx';
import AdminBarangPage from './pages/AdminBarangPage.jsx';
import PinjamPage from './pages/PinjamPage.jsx';
import LacakPage from './pages/LacakPage.jsx';
import AdminPeminjamanPage from './pages/AdminPeminjamanPage.jsx';
import AdminOpnamePage from './pages/AdminOpnamePage.jsx';
import AdminLaporanPage from './pages/AdminLaporanPage.jsx';
import { useAuth } from './context/AuthContext.jsx';

export default function App() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);

  // Tampilkan navbar khusus admin hanya saat berada di route /admin/* dan sudah login sebagai ADMIN
  const isAdminRoute = location.pathname.startsWith('/admin') && user?.role === 'ADMIN';

  function handleLogout() {
    setMenuOpen(false);
    logout();
    navigate('/login');
  }

  return (
    <div className="min-h-screen bg-base-200">
      {isAdminRoute ? (
        <div className="navbar-kemakom shadow-sm">
          <div className="navbar px-3 sm:px-4">
            <div className="flex-1 min-w-0">
              <Link to="/admin" className="btn btn-ghost text-base sm:text-lg font-bold gap-2 normal-case px-2">
                <img src="/kemakom-logo.png" alt="Logo KEMAKOM" className="w-7 h-7 sm:w-8 sm:h-8 object-contain shrink-0" />
                <span>KEMAKOM</span>
                <span className="text-sm font-normal opacity-80 hidden sm:inline">| Admin Inventaris</span>
              </Link>
            </div>

            {/* Menu Desktop */}
            <div className="hidden lg:flex flex-none items-center gap-1">
              <Link to="/admin" className="btn btn-ghost btn-sm">Dashboard</Link>
              <Link to="/admin/barang" className="btn btn-ghost btn-sm">Data Barang & Stok</Link>
              <Link to="/admin/peminjaman" className="btn btn-ghost btn-sm">Peminjaman</Link>
              <Link to="/admin/opname" className="btn btn-ghost btn-sm">Hitung Fisik</Link>
              <Link to="/admin/laporan" className="btn btn-ghost btn-sm">Laporan</Link>
              <Link to="/admin/katalog" className="btn btn-ghost btn-sm">Lihat Katalog</Link>
              <button onClick={handleLogout} className="btn btn-error btn-sm ml-1">Keluar</button>
            </div>

            {/* Tombol Hamburger Mobile & Tablet */}
            <div className="lg:hidden flex-none">
              <button
                type="button"
                aria-label="Toggle Menu"
                onClick={() => setMenuOpen((o) => !o)}
                className="btn btn-ghost btn-sm px-2"
              >
                <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  {menuOpen ? (
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  ) : (
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                  )}
                </svg>
              </button>
            </div>
          </div>

          {/* Dropdown Menu Mobile & Tablet */}
          {menuOpen && (
            <div className="lg:hidden px-4 pb-4 pt-1 flex flex-col gap-1 border-t border-white/15">
              <Link to="/admin" onClick={() => setMenuOpen(false)} className="btn btn-ghost btn-sm justify-start">Dashboard</Link>
              <Link to="/admin/barang" onClick={() => setMenuOpen(false)} className="btn btn-ghost btn-sm justify-start">Data Barang & Stok</Link>
              <Link to="/admin/peminjaman" onClick={() => setMenuOpen(false)} className="btn btn-ghost btn-sm justify-start">Peminjaman</Link>
              <Link to="/admin/opname" onClick={() => setMenuOpen(false)} className="btn btn-ghost btn-sm justify-start">Hitung Fisik</Link>
              <Link to="/admin/laporan" onClick={() => setMenuOpen(false)} className="btn btn-ghost btn-sm justify-start">Laporan</Link>
              <Link to="/admin/katalog" onClick={() => setMenuOpen(false)} className="btn btn-ghost btn-sm justify-start">Lihat Katalog</Link>
              <button onClick={handleLogout} className="btn btn-error btn-sm mt-2">Keluar</button>
            </div>
          )}
        </div>
      ) : (
        <div className="navbar navbar-kemakom shadow-sm px-2 sm:px-4 gap-2">
          <div className="flex-1 min-w-0">
            <Link to="/" className="btn btn-ghost text-base sm:text-lg font-bold gap-2 normal-case px-2">
              <img src="/kemakom-logo.png" alt="Logo KEMAKOM" className="w-7 h-7 sm:w-8 sm:h-8 object-contain shrink-0" />
              <span>KEMAKOM</span>
              <span className="text-sm font-normal opacity-80 hidden sm:inline">| Inventaris BEM</span>
            </Link>
          </div>
          <div className="flex-none flex items-center gap-1 sm:gap-2">
            <Link to="/" className="btn btn-ghost btn-xs sm:btn-sm">
              Katalog
            </Link>
            <Link to="/lacak" className="btn btn-outline btn-xs sm:btn-sm">
              Lacak Pinjaman
            </Link>
          </div>
        </div>
      )}

      <div className="bg-kemakom-page">
        <main className="max-w-[1440px] mx-auto px-4 sm:px-6 py-4 min-h-[calc(100vh-140px)]">
          <Routes>
            <Route path="/" element={<KatalogPage />} />
            <Route path="/pinjam" element={<PinjamPage />} />
            <Route path="/lacak" element={<LacakPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/admin" element={<AdminDashboardPage />} />
            <Route path="/admin/barang" element={<AdminBarangPage />} />
            <Route path="/admin/peminjaman" element={<AdminPeminjamanPage />} />
            <Route path="/admin/opname" element={<AdminOpnamePage />} />
            <Route path="/admin/laporan" element={<AdminLaporanPage />} />
            <Route path="/admin/katalog" element={<KatalogPage />} />
          </Routes>
        </main>
      </div>

      <footer className="border-t border-[rgba(24,26,23,0.08)] py-5 text-center text-xs text-[#767A71] mt-10">
        <p>Copyright &copy; 2026 Afit Fajar Rianto</p>
      </footer>
    </div>
  );
}
