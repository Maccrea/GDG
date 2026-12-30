# JagaRak

Aplikasi web manajemen inventori dan rantai pasok (*supply chain*) berbasis **AI multi-agent** yang sudah terhubung ke backend & REST API, membantu tim operasional memantau stok kritis lintas cabang, mendeteksi konflik data, menyusun usulan *Purchase Order* (PO), dan mengeksekusi tugas lapangan dengan alur persetujuan berbasis peran.

---

## ✨ Key Features

- **Command Center & Multi-Agent AI Office** — Orkestrasi empat divisi AI secara paralel dengan *speech bubble*, *stepper* alur kerja, dan sinkronisasi *stream* lintas halaman:
  - **Ino** (*Inventory*): memindai stok habis (*stockout*), kritis, dan menipis per cabang.
  - **Wiro** (*Warehouse*): mengecek stok cadangan gudang dan alur transfer.
  - **Prima** (*Procurement*): membandingkan supplier, menyusun draf PO, dan menyiapkan *Brief*.
  - **Tari** (*Store Ops*): memvalidasi kapasitas rak cabang dan tugas lapangan.
- **Brief & Conflict Detection** — Ringkasan hasil analisis lintas divisi beserta konflik stok dan resolusinya.
- **Human-in-the-Loop Approvals** — Proses berhenti di tahap persetujuan untuk diputuskan (*Setuju*, *Ubah*, atau *Tolak*) sebelum eksekusi lapangan.
- **Field Tasks, Audit Closure & Telegram Report** — Pelacakan tugas staf gudang/toko, penutupan audit, dan laporan akhir ke Telegram.
- **Backend Live + Opsional Mock** — Terhubung langsung ke backend API aktif, dengan opsi mode dummy lokal (`VITE_USE_MOCK`) untuk pengujian terisolasi.

---

## 🛠️ Tech Stack

- **Frontend:** React, TypeScript, Vite, React Router, TanStack Query, Zustand
- **UI & Icons:** Custom CSS (Light & Dark mode), Lucide React
- **Linting:** Oxlint
- **Backend & API:** REST API + *streaming* alur agen 

---

## 📋 System Prerequisites

- **Node.js** `v18+` (disarankan LTS)
- **npm** `v9+`
- **Git**
- Akses jaringan ke server backend/API (atau konfigurasi lokal sesuai `docs/api/README.md`)

---

## 🔐 Environment Variables

Buat file `.env.local` di direktori aplikasi (`apps/jagarak/.env.local`):

| Variable | Wajib | Default | Deskripsi |
|---|---|---|---|
| `VITE_API_BASE_URL` | Ya | - | Base URL backend REST API aktif |
| `VITE_USE_MOCK` | Opsional | `false` | Set `false` untuk memakai backend asli; set `true` hanya untuk uji coba dummy lokal |

Contoh `.env.local`:

```env
VITE_API_BASE_URL=https://gdg-kappa-nine.vercel.app/api/v1
VITE_USE_MOCK=false
```

---

## 🚀 Getting Started

1. **Clone repositori**
   ```bash
   git clone <URL_REPO_GITHUB_KAMU>
   cd <NAMA_FOLDER_REPO>/apps/jagarak
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Konfigurasi environment variables**
   Buat `.env.local` dan isi `VITE_API_BASE_URL` serta `VITE_USE_MOCK=false`.

4. **Jalankan aplikasi**
   ```bash
   npm run dev
   ```
   Buka alamat yang muncul di terminal (default `http://localhost:5173`).

5. **Build produksi (opsional)**
   ```bash
   npm run build
   ```

---

## 💡 Usage Example

1. Login menggunakan salah satu akun demo per role yang tersedia di UI.
2. Di **Command Center**, pastikan instruksi analisis terisi (misalnya *"Cek stok kritis semua cabang dan usulkan PO terbaik"*), lalu klik **Mulai analisis**.
3. Pantau *stepper* dan kerja 4 divisi hingga alur berhenti di tahap persetujuan.
4. Buka **Brief Manager** / **Approvals** untuk meninjau konflik dan memutuskan usulan PO.
5. Selesaikan tugas lapangan di **Command Center** / **Transfers**, lalu cek status penutupan audit dan pengiriman laporan Telegram.



---

## 🔑 Demo Credentials

Akun demo per role sudah disediakan langsung di halaman login UI. Password semua akun demo: `demo1234`

| Role | Email / Akun (sesuai UI) | Hak Akses Utama |
|---|---|---|
| Ops Manager | `<manajer@jagarak.id>` | Mulai analisis, tutup run, tinjau & putuskan approval |
| Procurement Staff | `<procurement@jagarak.id>` | Kelola draf PO & data supplier |
| Warehouse Staff | `<gudang@jagarak.id>` | Pantau gudang, kirim/terima transfer, tugas gudang |
| Store Staff | `<toko@jagarak.id>` | Pantau stok cabang & selesaikan tugas toko |
| Inventory Staff | `<inventory@jagarak.id>` | Pantau stok cabang, ROP, dan heatmap inventori |

> Catatan: kredensial di atas khusus untuk keperluan demo dan evaluasi juri.

---

## 📄 License & Acknowledgments

- **License:** MIT License (sertakan berkas `LICENSE` di root repositori jika belum ada).
- **Acknowledgments:**
  - Dikembangkan untuk kompetisi **GDG 2026** oleh tim **B.O.S**.
  - Terima kasih kepada ekosistem React, TypeScript, Vite, TanStack Query, Zustand, Lucide React, dan Oxlint.