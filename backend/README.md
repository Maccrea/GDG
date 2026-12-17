# JagaRak — Backend API (FastAPI + MySQL 8)

Backend resmi **JagaRak** (Agentic SCM) sesuai kontrak API di blueprint teknis (halaman 6–8).
Semua endpoint berada di bawah prefix `/api/v1`, memakai JSON `snake_case`, UUID string, timestamp WIB (`+07:00`), dan autentikasi **Bearer JWT**.

---

## 1. Penjelasan Singkat Struktur Folder

- `app/main.py` — Titik masuk aplikasi FastAPI, CORS, error handler seragam, dan pendaftaran semua route.
- `app/config.py` — Pengaturan dari `.env` (URL database, JWT secret, webhook secret, bobot skor supplier).
- `app/models/` — 20 tabel database (User, Branch, Location, Product, Supplier, Inventory, StockMovement, SalesDaily, PR, PO, GoodsReceipt, Transfer, AgentRun, AgentStep, PendingAction, AuditLog).
- `app/routers/` — Semua endpoint API yang diminta Frontend:
  - `auth.py` (`/auth/login`, `/auth/me`)
  - `master.py` (`/dashboard/summary`, `/branches`, `/products`, `/suppliers`)
  - `inventory.py` (`/inventory`, `/inventory/{product_id}/{location_id}`, `/stock-movements`, `/sales/daily`)
  - `approvals.py` (`/approvals`, `/approvals/{id}/approve|modify|reject`)
  - `procurement.py` (`/purchase-requisitions`, `/purchase-orders`, `/webhooks/supplier`, `/purchase-orders/{id}/goods-receipts`)
  - `transfers.py` (`/transfers`, `/transfers/{id}/receive`)
  - `agent.py` (`/agent/runs`, `/agent/runs/{id}/stream` untuk SSE, `/agent/runs/{id}/cancel`)
  - `admin.py` (`/audit-logs`, `/dev/simulate`)
- `app/services/forecast.py` — Rumus deterministik `avg_daily`, `sigma`, `safety_stock`, `ROP`, `order_qty`, dan skor supplier (0,4 harga + 0,3 lead time + 0,2 reliabilitas + 0,1 MOQ fit).
- `app/tools/registry.py` — **12 Tool Agen P0** tervalidasi Pydantic (untuk dipakai oleh tim **AI**).
- `app/services/agent_orchestrator.py` — Alur kerja agen end-to-end (scan → forecast → cek gudang/supplier → buat draft PR/PO → berhenti di Approval Gate → lanjut setelah keputusan manusia).
- `scripts/init_db.py` & `scripts/seed_data.py` — Membuat tabel & mengisi data sintetis (4 cabang, 40 SKU FMCG, 90 hari penjualan, 4 supplier).

---

## 2. Cara Menjalankan di Laptop (Pemula Friendly)

Buka terminal (PowerShell) di folder `d:\GDG Lomba\backend`:

### A. Inisialisasi Database & Seed Data
Secara default `.env` memakai SQLite (`jagarak_dev.db`) agar langsung jalan tanpa setup password MySQL.

```powershell
# Jalankan script ini untuk membuat tabel + isi 40 SKU & 90 hari penjualan
.\.venv\Scripts\python.exe scripts\init_db.py --reset
```

#### (Opsional / Untuk Produksi) Menyambungkan ke MySQL 8 Lokal
Di laptop ini `MySQL80` sudah berjalan. Jika mau pakai MySQL 8:
1. Buka file `d:\GDG Lomba\backend\.env`.
2. Ganti baris `DATABASE_URL=...` menjadi:
   ```env
   DATABASE_URL=mysql+pymysql://root:PASSWORD_MYSQL_KAMU@127.0.0.1:3306/jagarak?charset=utf8mb4
   ```
3. Jalankan ulang `.\.venv\Scripts\python.exe scripts\init_db.py --reset` (database `jagarak` akan dibuat otomatis).

### B. Menjalankan Server API
```powershell
.\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
```

Jika berhasil, buka browser ke:
- **Swagger UI (Dokumentasi & Coba API langsung):** http://127.0.0.1:8000/docs
- **Health check:** http://127.0.0.1:8000/health

---

## 3. Info Penting untuk Rekan Frontend (FE)

Kasih info ini ke teman FE kamu:
- **Base URL:** `http://127.0.0.1:8000/api/v1`
- **Docs Interaktif:** `http://127.0.0.1:8000/docs`
- **Akun Login Demo:**
  - Manajer Operasional: `manajer@jagarak.id` / `demo1234` (role: `ops_manager`)
  - Owner (opsional, PO > Rp5.000.000): `owner@jagarak.id` / `owner1234` (role: `owner`)
- **SSE (`GET /api/v1/agent/runs/{id}/stream`):** Gunakan `@microsoft/fetch-event-source` agar header `Authorization: Bearer <token>` ikut terkirim (karena `EventSource` bawaan browser tidak bisa kirim custom header).
- **Demo Simulator (`POST /api/v1/dev/simulate`):** Kirim `{"scenario": "demand_spike"}` (atau `"supplier_delay"` / `"short_delivery"`) untuk langsung memicu kondisi darurat saat presentasi.

---

## 4. Info Penting untuk Rekan AI

- Seluruh backend & agen hidup di satu FastAPI repo ini (`d:\GDG Lomba\backend`).
- **12 Tool P0** sudah siap dan tervalidasi Pydantic di `app/tools/registry.py`.
- Loop agen saat ini sudah berjalan end-to-end secara deterministik di `app/services/agent_orchestrator.py`. Untuk menyambungkan LLM asli (Gemini / OpenAI function calling), cukup panggil `execute_tool(db, tool_name, args)` dan catat event ke `record_and_emit_step(...)`.

---

## 5. Menjalankan Automated Test

```powershell
.\.venv\Scripts\pytest.exe -v
```
