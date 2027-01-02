import type { Side } from 'driver.js'
import type { Role } from '../../types/roles'
import { canSee, type PageKey } from '../../lib/permission'
import type { TourId } from '../../stores/tour-store'

export type TourStep = {
  /** Kunci stabil untuk menandai langkah yang sudah pernah dicapai (anti-loop). */
  key: string
  /** Rute halaman yang harus aktif sebelum langkah ditampilkan. */
  route: string
  /** Hak akses halaman; langkah dilewati bila peran tidak bisa membuka rute tsb. */
  page?: PageKey
  element?: string
  title: string
  description: string
  side?: Side
  align?: 'start' | 'center' | 'end'
  action?: 'simulate'
  /** Tunggu (maks. beberapa detik) sampai seluruh data halaman siap dimuat. */
  waitForReady?: boolean
}

export function buildTourSteps(role: Role | undefined, tour: TourId = 'welcome'): TourStep[] {
  if (tour === 'simulate') return buildSimulateTourSteps(role)
  const steps: TourStep[] = [
    {
      key: 'welcome:greeting',
      route: '/',
      title: 'Selamat datang di JagaRak 👋',
      description:
        'Saya akan memandu Anda keliling aplikasi dalam ±1 menit. Setiap kotak kuning adalah bagian yang sedang dijelaskan. Klik "Lanjut" untuk berpindah, atau "Lewati" kapan saja.',
      align: 'center',
    },
    {
      key: 'welcome:sidebar',
      route: '/',
      element: '[data-tour="sidebar-nav"]',
      title: 'Semua menu ada di sini',
      description:
        'Navigasi dikelompokkan menjadi Operasi, Rantai pasok, dan Insight. Menu yang tidak sesuai dengan peran Anda memang sengaja disembunyikan.',
      side: 'right',
      align: 'start',
    },
    {
      key: 'welcome:search',
      route: '/',
      element: '[data-tour="topbar-search"]',
      title: 'Cari apa saja',
      description:
        'Ketik nama produk atau cabang di sini — hasilnya langsung tersaring di halaman Inventory, Pengadaan, Transfer, dan Master Data. Pintasan: tekan "/" di keyboard.',
      side: 'bottom',
      align: 'end',
    },
    {
      key: 'welcome:simulate',
      route: '/',
      element: '[data-tour="topbar-simulate"]',
      title: 'Simulasi lonjakan demand',
      description:
        'Tombol ini memicu situasi darurat palsu: lonjakan penjualan di beberapa cabang. AI akan menganalisis stok dan menyiapkan usulan. Hanya Manajer Operasional yang dapat menjalankannya.',
      side: 'bottom',
      align: 'end',
    },
    {
      key: 'welcome:replay',
      route: '/',
      element: '[data-tour="topbar-tour"]',
      title: 'Panduan bisa diulang',
      description:
        'Kapan pun bingung, klik ikon kompas ini untuk memutar ulang tur dari awal.',
      side: 'bottom',
      align: 'end',
    },
    {
      key: 'welcome:analysis',
      route: '/',
      element: '[data-tour="cc-analysis"]',
      title: 'Mulai analisis',
      description:
        'Tombol ini menyuruh 4 agen AI (Ino, Wiro, Prima, Tari) memeriksa stok saat ini. Mereka akan menulis ringkasan, membuat usulan, dan menyiapkan tugas lapangan. Tombolnya terkunci untuk peran yang tidak berwenang.',
      side: 'bottom',
      align: 'center',
    },
    {
      key: 'welcome:teams',
      route: '/',
      element: '[data-tour="cc-team"]',
      title: 'Tim 4 agen AI',
      description:
        'Avatar di kanan menunjukkan kondisi tiap agen: standby, bekerja, menunggu persetujuan, atau selesai. Klik agen untuk membuka obrolannya.',
      side: 'bottom',
      align: 'center',
    },
    {
      key: 'welcome:heatmap',
      route: '/',
      element: '[data-tour="cc-heatmap"]',
      title: 'Peta stok per cabang',
      description:
        'Warna sel menunjukkan status stok tiap produk di setiap cabang — dari aman sampai habis. Sorot satu sel untuk melihat angkanya.',
      side: 'top',
      align: 'center',
    },
  ]

  if (canSee(role, 'inventory')) {
    steps.push({
      key: 'welcome:inventory-filters',
      route: '/inventory',
      page: 'inventory',
      element: '[data-tour="inv-filters"]',
      title: 'Filter stok',
      description:
        'Pilih status (Habis / Hampir habis / Menumpuk / Aman), cabang, atau kategori untuk menyaring tabel. Bar warna di atas adalah proporsi status seluruh stok — klik salah satu untuk filter cepat.',
      side: 'bottom',
      align: 'start',
    })
    steps.push({
      key: 'welcome:inventory-table',
      route: '/inventory',
      page: 'inventory',
      element: '[data-tour="inv-table"]',
      title: 'Tabel stok & level ROP',
      description:
        'Klik satu baris untuk membuka detail produk: proyeksi permintaan, riwayat pergerakan, dan daftar supplier. Garis hitam pada batang adalah batas pesan ulang (ROP).',
      side: 'top',
      align: 'center',
      waitForReady: true,
    })
  }

  if (canSee(role, 'approvals')) {
    steps.push({
      key: 'welcome:nav-approvals',
      route: '/',
      element: '[data-tour="nav-approvals"]',
      title: 'Persetujuan',
      description:
        'Semua usulan AI (PO, transfer, penyesuaian stok) masuk ke halaman ini. Anda bisa menyetujui, menolak, atau mengubah angka sebelum dieksekusi.',
      side: 'right',
      align: 'start',
    })
  }

  if (canSee(role, 'procurement')) {
    steps.push({
      key: 'welcome:nav-procurement',
      route: '/',
      element: '[data-tour="nav-procurement"]',
      title: 'Pengadaan',
      description:
        'Pantau Purchase Order & Purchase Requisition. Staf Gudang bisa menandai barang diterima; Staf Procurement memantau status PO hingga lunas.',
      side: 'right',
      align: 'start',
    })
  }

  if (canSee(role, 'transfers')) {
    steps.push({
      key: 'welcome:nav-transfers',
      route: '/',
      element: '[data-tour="nav-transfers"]',
      title: 'Transfer stok antar lokasi',
      description:
        'Di sinilah perpindahan barang antar gudang dan toko dikelola: packing, kirim (dispatch), lalu terima. Badge biru menunjukkan transfer yang masih berjalan.',
      side: 'right',
      align: 'start',
    })
  }

  if (canSee(role, 'history')) {
    steps.push({
      key: 'welcome:nav-history',
      route: '/',
      element: '[data-tour="nav-history"]',
      title: 'Riwayat & audit',
      description:
        'Lihat semua run agen, siapa yang memutuskan apa, dan jejak audit yang bisa ditelusuri. Cocok untuk evaluasi kinerja AI dan pemeriksaan.',
      side: 'right',
      align: 'start',
    })
  }

  if (canSee(role, 'master')) {
    steps.push({
      key: 'welcome:nav-master',
      route: '/',
      element: '[data-tour="nav-master"]',
      title: 'Master data',
      description:
        'Kelola data induk: cabang, produk, supplier, lokasi, dan kategori. Perubahan di sini memengaruhi semua perhitungan stok dan pengadaan.',
      side: 'right',
      align: 'start',
    })
  }

  if (canSee(role, 'office')) {
    steps.push({
      key: 'welcome:office',
      route: '/ai-office',
      page: 'office',
      element: '[data-tour="office-room"]',
      title: 'Kantor AI',
      description:
        'Di halaman ini Ino, Wiro, Prima, dan Tari bekerja. Klik karakter untuk melihat analisis atau memberi tugas langsung ke agennya.',
      side: 'bottom',
      align: 'center',
    })
  }

  steps.push({
    key: 'welcome:done',
    route: '/',
    title: 'Tur selesai 🎉',
    description:
      'Itu dia dasar-dasarnya. Anda bisa mengulang tur kapan saja lewat tombol "Panduan" di pojok kanan atas. Selamat bekerja!',
    align: 'center',
  })

  return steps
}

function buildSimulateTourSteps(role: Role | undefined): TourStep[] {
  const canRun = canSee(role, 'home') && role === 'ops_manager'
  const steps: TourStep[] = [
    {
      key: 'simulate:button',
      route: '/',
      element: '[data-tour="topbar-simulate"]',
      title: 'Simulasi lonjakan demand',
      description: canRun
        ? 'Tombol ini memicu skenario darurat: stok di beberapa cabang turun tiba-tiba seperti terkena lonjakan penjualan. Saya akan menjalankannya untuk Anda sekarang, lalu menunjukkan apa yang terjadi di setiap halaman.'
        : 'Ini tombol Simulasi lonjakan demand. Tombol ini hanya bisa dijalankan Manajer Operasional — peran Anda akan melihat pratinjau alurnya saja.',
      side: 'bottom',
      align: 'end',
    },
    {
      key: 'simulate:running',
      route: canRun ? '/ai-office' : '/',
      title: canRun ? 'Skenario sedang dijalankan…' : 'Alur simulasi',
      description: canRun
        ? 'Sistem menurunkan stok di beberapa rak untuk meniru lonjakan penjualan mendadak. Data stok dan dashboard langsung diperbarui, lalu 4 agen AI mulai membaca ulang kondisi gudang.'
        : 'Saat dijalankan, sistem menurunkan stok di beberapa rak, memperbarui dashboard, lalu 4 agen AI mulai membaca ulang kondisi gudang. Halaman Kantor AI menampilkan prosesnya.',
      align: 'center',
      action: canRun ? 'simulate' : undefined,
    },
    {
      key: 'simulate:office-room',
      route: '/ai-office',
      page: 'office',
      element: '[data-tour="office-room"]',
      title: 'Agen bekerja di kantor AI',
      description:
        'Halaman ini menampilkan Ino, Wiro, Prima, dan Tari yang sedang menganalisis stok, permintaan, dan kebutuhan pengadaan.',
      side: 'bottom',
      align: 'center',
    },
    {
      key: 'simulate:office-chat',
      route: '/ai-office',
      page: 'office',
      element: '[data-tour="office-chat"]',
      title: 'Lihat temuan agen',
      description:
        'Panel ini menampilkan chat dan kartu analisis: proyeksi, rekomendasi, dan angka yang perlu diputuskan. Pilih tab agen untuk membaca detail temuannya.',
      side: 'top',
      align: 'center',
    },
    {
      key: 'simulate:stepper',
      route: '/',
      element: '[data-tour="cc-stepper"]',
      title: 'Ikuti tahapan simulasi',
      description:
        'Stepper menunjukkan tahap yang dilalui agen: analisis → usulan → persetujuan → eksekusi → audit. Setiap tahap terisi otomatis oleh sistem.',
      side: 'bottom',
      align: 'center',
      waitForReady: true,
    },
    {
      key: 'simulate:heatmap',
      route: '/',
      element: '[data-tour="cc-heatmap"]',
      title: 'Dampak ke stok',
      description:
        'Peta stok berubah setelah simulasi: sel merah atau oranye adalah cabang yang terdampak lonjakan dan perlu ditindaklanjuti.',
      side: 'bottom',
      align: 'center',
    },
  ]

  if (canSee(role, 'approvals')) {
    steps.push({
      key: 'simulate:approvals',
      route: '/',
      element: '[data-tour="nav-approvals"]',
      title: 'Usulan menunggu keputusan',
      description:
        'Hasil simulasi biasanya memunculkan satu atau lebih usulan. Buka menu Persetujuan untuk meninjau, menyetujui, atau menolak usulan agen.',
      side: 'right',
      align: 'start',
    })
  }

  if (canSee(role, 'inventory')) {
    steps.push({
      key: 'simulate:inventory',
      route: '/inventory',
      page: 'inventory',
      element: '[data-tour="inv-table"]',
      title: 'Cek dampaknya di stok',
      description:
        'Bandingkan level stok sebelum dan sesudah simulasi. Baris dengan status merah atau oranye adalah yang terdampak dan perlu ditindaklanjuti.',
      side: 'top',
      align: 'center',
      waitForReady: true,
    })
  }

  steps.push({
    key: 'simulate:done',
    route: '/',
    element: '[data-tour="topbar-simulate"]',
    title: 'Sekarang giliran Anda 🚀',
    description:
      'Klik tombol Simulasi lonjakan ini untuk mencoba sendiri kapan pun. Agen akan langsung menganalisis dampaknya. Untuk mengulang panduan ini, klik ikon kompas di sebelahnya.',
    side: 'bottom',
    align: 'end',
  })

  return steps
}
