import type { Side } from 'driver.js'
import type { Role } from '../../types/roles'
import { canSee } from '../../lib/permission'
import type { TourId } from '../../stores/tour-store'

export type TourStep = {
  /** Selector CSS elemen yang disorot. Kosong = popover di tengah layar (tanpa sorotan). */
  element?: string
  title: string
  description: string
  side?: Side
  align?: 'start' | 'center' | 'end'
  /** Rute yang harus dibuka sebelum langkah ini ditampilkan. */
  route?: string
  /** Aksi yang dijalankan otomatis saat langkah ini tampil. */
  action?: 'simulate'
}

/**
 * Tur disusun per peran supaya user baru tidak diarahkan ke tombol/menu yang
 * memang tidak bisa mereka pakai. Halaman yang di-guard hanya muncul jika
 * `canSee(role, page)` true, jadi tur ini tetap sinkron dengan permission.
 */
export function buildTourSteps(role: Role | undefined, tour: TourId = 'welcome'): TourStep[] {
  if (tour === 'simulate') return buildSimulateTourSteps(role)
  const steps: TourStep[] = [
    {
      title: 'Selamat datang di JagaRak 👋',
      description:
        'Saya akan memandu Anda keliling aplikasi dalam ±1 menit. Setiap kotak kuning adalah bagian yang sedang dijelaskan. Klik "Lanjut" untuk berpindah, atau "Lewati" kapan saja.',
      align: 'center',
    },
    {
      element: '[data-tour="sidebar-nav"]',
      title: 'Semua menu ada di sini',
      description:
        'Navigasi dikelompokkan menjadi Operasi, Rantai pasok, dan Insight. Menu yang tidak sesuai dengan peran Anda memang sengaja disembunyikan.',
      side: 'right',
      align: 'start',
      route: '/',
    },
    {
      element: '[data-tour="topbar-search"]',
      title: 'Cari apa saja',
      description:
        'Ketik nama produk atau cabang di sini — hasilnya langsung tersaring di halaman Inventory, Pengadaan, Transfer, dan Master Data. Pintasan: tekan "/" di keyboard.',
      side: 'bottom',
      align: 'end',
    },
    {
      element: '[data-tour="topbar-simulate"]',
      title: 'Simulasi lonjakan demand',
      description:
        'Tombol ini memicu situasi darurat palsu: lonjakan penjualan di beberapa cabang. AI akan menganalisis stok dan menyiapkan usulan. Hanya Manajer Operasional yang dapat menjalankannya.',
      side: 'bottom',
      align: 'end',
      route: '/',
    },
    {
      element: '[data-tour="topbar-tour"]',
      title: 'Panduan bisa diulang',
      description:
        'Kapan pun bingung, klik ikon kompas ini untuk memutar ulang tur dari awal.',
      side: 'bottom',
      align: 'end',
      route: '/',
    },
    {
      element: '[data-tour="cc-start"]',
      title: 'Mulai analisis',
      description:
        'Tekan tombol ini untuk menyuruh 4 agen AI (Ino, Wiro, Prima, Tari) memeriksa stok saat ini. Mereka akan menulis ringkasan, membuat usulan, dan menyiapkan tugas lapangan.',
      side: 'bottom',
      align: 'center',
      route: '/',
    },
    {
      element: '[data-tour="cc-stepper"]',
      title: 'Tahap kerja agen',
      description:
        'Stepper ini menunjukkan posisi agen: analisis → usulan → persetujuan → eksekusi → audit. Anda bisa menutup tur lalu menekan "Mulai analisis" dan melihat tahapannya berjalan sendiri.',
      side: 'bottom',
      align: 'center',
      route: '/',
    },
    {
      element: '[data-tour="cc-divisions"]',
      title: '4 divisi AI',
      description:
        'Tiap kartu adalah satu agen: Ino (Inventory), Wiro (Gudang), Prima (Procurement), dan Tari (Toko). Klik agen mana saja di sidebar untuk ngobrol langsung dengannya.',
      side: 'top',
      align: 'center',
      route: '/',
    },
    {
      element: '[data-tour="cc-field-tasks"]',
      title: 'Tugas lapangan',
      description:
        'Setelah usulan disetujui, tugas-tugas fisik seperti "Isi rak" atau "Terima barang" muncul di sini. Staf Gudang dan Staf Toko menandai tugas selesai — Manajer bisa memantau dari sini.',
      side: 'top',
      align: 'center',
      route: '/',
    },
  ]

  if (canSee(role, 'inventory')) {
    steps.push({
      element: '[data-tour="inv-filters"]',
      title: 'Filter stok',
      description:
        'Pilih status (Habis / Hampir habis / Menumpuk / Aman), cabang, atau kategori untuk menyaring tabel. Bar warna di atas adalah proporsi status seluruh stok — klik salah satu untuk filter cepat.',
      side: 'bottom',
      align: 'start',
      route: '/inventory',
    })
    steps.push({
      element: '[data-tour="inv-table"]',
      title: 'Tabel stok & level ROP',
      description:
        'Klik satu baris untuk membuka detail produk: proyeksi permintaan, riwayat pergerakan, dan daftar supplier. Garis hitam pada batang adalah batas pesan ulang (ROP).',
      side: 'top',
      align: 'center',
      route: '/inventory',
    })
  }

  if (canSee(role, 'approvals')) {
    steps.push({
      element: '[data-tour="nav-approvals"]',
      title: 'Persetujuan',
      description:
        'Semua usulan AI (PO, transfer, penyesuaian stok) masuk ke halaman ini. Anda bisa menyetujui, menolak, atau mengubah angka sebelum dieksekusi.',
      side: 'right',
      align: 'start',
      route: '/',
    })
  }

  if (canSee(role, 'procurement')) {
    steps.push({
      element: '[data-tour="nav-procurement"]',
      title: 'Pengadaan',
      description:
        'Pantau Purchase Order & Purchase Requisition. Staf Gudang bisa menandai barang diterima; Staf Procurement memantau status PO hingga lunas.',
      side: 'right',
      align: 'start',
      route: '/',
    })
  }

  if (canSee(role, 'transfers')) {
    steps.push({
      element: '[data-tour="nav-transfers"]',
      title: 'Transfer stok antar lokasi',
      description:
        'Di sinilah perpindahan barang antar gudang dan toko dikelola: packing, kirim (dispatch), lalu terima. Badge biru menunjukkan transfer yang masih berjalan.',
      side: 'right',
      align: 'start',
      route: '/',
    })
  }

  if (canSee(role, 'history')) {
    steps.push({
      element: '[data-tour="nav-history"]',
      title: 'Riwayat & audit',
      description:
        'Lihat semua run agen, siapa yang memutuskan apa, dan jejak audit yang bisa ditelusuri. Cocok untuk evaluasi kinerja AI dan pemeriksaan.',
      side: 'right',
      align: 'start',
      route: '/',
    })
  }

  if (canSee(role, 'master')) {
    steps.push({
      element: '[data-tour="nav-master"]',
      title: 'Master data',
      description:
        'Kelola data induk: cabang, produk, supplier, lokasi, dan kategori. Perubahan di sini memengaruhi semua perhitungan stok dan pengadaan.',
      side: 'right',
      align: 'start',
      route: '/',
    })
  }

  steps.push({
    title: 'Tur selesai 🎉',
    description:
      'Itu dia dasar-dasarnya. Anda bisa mengulang tur kapan saja lewat tombol "Panduan" di pojok kanan atas. Selamat bekerja!',
    align: 'center',
    route: '/',
  })

  return steps
}

/** Tur fokus untuk tombol "Simulasi lonjakan demand". */
function buildSimulateTourSteps(role: Role | undefined): TourStep[] {
  const canRun = canSee(role, 'home') && role === 'ops_manager'
  const steps: TourStep[] = [
    {
      element: '[data-tour="topbar-simulate"]',
      title: 'Simulasi lonjakan demand',
      description: canRun
        ? 'Tombol ini memicu skenario darurat: stok di beberapa cabang turun tiba-tiba seperti terkena lonjakan penjualan. Saya akan menjalankannya untuk Anda sekarang, lalu menunjukkan apa yang terjadi di setiap halaman.'
        : 'Ini tombol Simulasi lonjakan demand. Tombol ini hanya bisa dijalankan Manajer Operasional — peran Anda akan melihat pratinjau alurnya saja.',
      side: 'bottom',
      align: 'end',
      route: '/',
    },
    {
      title: 'Skenario sedang dijalankan…',
      description:
        'Sistem menurunkan stok di beberapa rak untuk meniru lonjakan penjualan mendadak. Data stok dan dashboard langsung diperbarui, lalu 4 agen AI mulai membaca ulang kondisi gudang.',
      align: 'center',
      route: '/',
      action: canRun ? 'simulate' : undefined,
    },
    {
      element: '[data-tour="office-room"]',
      title: 'Agen bekerja di kantor AI',
      description:
        'Setelah simulasi dimulai, halaman pindah ke Kantor AI. Empat agen — Ino, Wiro, Prima, dan Tari — mulai menganalisis stok, permintaan, dan kebutuhan pengadaan.',
      side: 'top',
      align: 'center',
      route: '/ai-office',
    },
    {
      element: '[data-tour="office-chat"]',
      title: 'Lihat temuan agen',
      description:
        'Panel ini menampilkan chat dan kartu analisis: proyeksi, rekomendasi, dan angka yang perlu diputuskan. Pilih tab agen untuk membaca detail temuannya.',
      side: 'top',
      align: 'center',
      route: '/ai-office',
    },
    {
      element: '[data-tour="cc-divisions"]',
      title: 'Hasil analisis 4 divisi',
      description:
        'Kembali ke Beranda. Setelah simulasi, kartu ini terisi ringkasan setiap divisi beserta temuan dan brief dari agen.',
      side: 'top',
      align: 'center',
      route: '/',
    },
    {
      element: '[data-tour="cc-stepper"]',
      title: 'Ikuti tahapan simulasi',
      description:
        'Stepper menunjukkan tahap yang dilalui agen: analisis → usulan → persetujuan → eksekusi → audit. Setiap tahap terisi otomatis oleh sistem.',
      side: 'bottom',
      align: 'center',
      route: '/',
    },
  ]

  if (canSee(role, 'approvals')) {
    steps.push({
      element: '[data-tour="nav-approvals"]',
      title: 'Usulan menunggu keputusan',
      description:
        'Hasil simulasi biasanya memunculkan satu atau lebih usulan. Buka menu Persetujuan untuk meninjau, menyetujui, atau menolak usulan agen.',
      side: 'right',
      align: 'start',
      route: '/',
    })
  }

  if (canSee(role, 'inventory')) {
    steps.push({
      element: '[data-tour="inv-table"]',
      title: 'Cek dampaknya di stok',
      description:
        'Bandingkan level stok sebelum dan sesudah simulasi. Baris dengan status merah atau oranye adalah yang terdampak dan perlu ditindaklanjuti.',
      side: 'top',
      align: 'center',
      route: '/inventory',
    })
  }

  steps.push({
    element: '[data-tour="topbar-simulate"]',
    title: 'Sekarang giliran Anda 🚀',
    description:
      'Klik tombol Simulasi lonjakan ini untuk mencoba sendiri kapan pun. Agen akan langsung menganalisis dampaknya. Untuk mengulang panduan ini, klik ikon kompas di sebelahnya.',
    side: 'bottom',
    align: 'end',
    route: '/',
  })

  return steps
}


