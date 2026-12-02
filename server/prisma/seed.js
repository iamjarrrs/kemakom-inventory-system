import bcrypt from 'bcryptjs';
import pkg from '@prisma/client';
const { PrismaClient } = pkg;

const prisma = new PrismaClient();

async function main() {
  const adminAccounts = [
    {
      nama: 'Admin 25',
      email: 'admin25',
      role: 'ADMIN',
      password_hash: await bcrypt.hash('adminKemakom25', 10),
    },
    {
      nama: 'Admin Fajar',
      email: 'adminFajar',
      role: 'ADMIN',
      password_hash: await bcrypt.hash('J4rsss', 10),
    },
  ];

  for (const admin of adminAccounts) {
    await prisma.user.upsert({
      where: { email: admin.email },
      update: {
        nama: admin.nama,
        role: admin.role,
        password_hash: admin.password_hash,
        is_active: true,
      },
      create: admin,
    });
  }

  const kategoriList = [
    { nama: 'Perlengkapan Elektronik', kode_prefix: 'PE' },
    { nama: 'Perlengkapan Media', kode_prefix: 'PM' },
    { nama: 'Perlengkapan Olahraga', kode_prefix: 'PO' },
    { nama: 'Perabotan', kode_prefix: 'PB' },
    { nama: 'Perlengkapan Administrasi', kode_prefix: 'PA' },
    { nama: 'P3K', kode_prefix: 'P3K' },
  ];

  for (const k of kategoriList) {
    await prisma.kategori.upsert({
      where: { nama: k.nama },
      update: {},
      create: k,
    });
  }

  console.log('Seed selesai: 2 akun admin (admin25, adminFajar) & 6 kategori siap.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
