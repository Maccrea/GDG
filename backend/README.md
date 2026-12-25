# JagaRak v2 — Backend API (FastAPI + MySQL 8)

Backend resmi **JagaRak v2 (Multi-Agent SCM)** dengan **5 Role RBAC**, **33 Tabel Database**, alur **Multi-Agen 10 Langkah (Frozen Snapshot → 4 Divisi Paralel → Brief → Approval Gate → Field Tasks → Telegram)**, dan **Demo Tools**.

---

## 1. 5 Akun Demo Login (`password` semua: `demo1234`)

| ID | Nama | Email | Role | `branch_id` | Wewenang Utama |
| :--- | :--- | :--- | :--- | :---: | :--- |
| `u-01` | Sari Kusuma | `manajer@jagarak.id` | `ops_manager` | `null` | Mulai/tutup run, semua approval (PO ≥ Rp5jt, adjustment), master/kategori, Telegram, demo tools |
| `u-02` | Rina Wulandari | `inventory@jagarak.id` | `inventory_staff` | `null` | Stock count & rekonsiliasi, lihat run & audit log |
| `u-03` | Dedi Pratama | `gudang@jagarak.id` | `warehouse_staff` | `null` | Goods receipt PO, dispatch transfer |
| `u-04` | Maya Anggraini | `procurement@jagarak.id` | `procurement_staff` | `null` | Putuskan PO < Rp5jt & transfer, kirim Brief Telegram |
| `u-05` | Agus Setiawan | `toko@jagarak.id` | `store_staff` | `b-A` | Terima transfer & isi rak (`fill_shelf`), otomatis terfilter cabang `b-A` |

---

## 2. Cara Menjalankan Lokal (Pemula Friendly)

Buka PowerShell di folder `d:\GDG Lomba\backend`:

```powershell
# 1. Buat / reset 33 tabel + seed data sintetis (40 SKU, 4 cabang, 90 hari penjualan)
.\.venv\Scripts\python.exe scripts\init_db.py --reset

# 2. Jalankan server API
.\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000

# 3. Jalankan seluruh automated test (21 test)
.\.venv\Scripts\pytest.exe -v
```

Buka di browser:
- **Swagger UI:** http://127.0.0.1:8000/docs
- **Health Check:** http://127.0.0.1:8000/api/v1/health

### Menyambungkan ke MySQL 8 atau Telegram Bot
Edit file `.env` (jangan pernah commit `.env` ke GitHub!):
```env
# MySQL 8:
DATABASE_URL=mysql+pymysql://root:PASSWORD_MYSQL@127.0.0.1:3306/jagarak?charset=utf8mb4

# Telegram (opsional — jika kosong, pesan dicatat status='skipped' tanpa error):
TELEGRAM_BOT_TOKEN=
TELEGRAM_CHAT_ID=
DEMO_MODE=true
APPROVAL_PO_THRESHOLD=5000000
```

---

## 3. Dokumen Handoff Tim (FE & AI)

- [`API_DOCS.md`](API_DOCS.md) — Dokumentasi lengkap seluruh endpoint v2 beserta Role & JSON asli.
- [`docs/JagaRak_API_Documentation.docx`](docs/JagaRak_API_Documentation.docx) — Versi Word siap kirim WA.
- [`docs/openapi.json`](docs/openapi.json) & [`docs/sample_responses.json`](docs/sample_responses.json) — Kontrak OpenAPI (import Postman) & dummy JSON asli.
- [`docs/JagaRak_ERD_Ringkas.png`](docs/JagaRak_ERD_Ringkas.png), [`docs/JagaRak_ERD.png`](docs/JagaRak_ERD.png), [`docs/JagaRak_ERD.svg`](docs/JagaRak_ERD.svg), [`docs/JagaRak_ERD.dbml`](docs/JagaRak_ERD.dbml), [`docs/ERD.md`](docs/ERD.md) — Diagram ERD lengkap **33 tabel** dengan notasi Crow's Foot (`1:N`, `0..1:N`, `M:N`).
- **Untuk Tim AI:** Tool terkunci per divisi ada di `app/tools/registry.py`, orchestrator 10 langkah ada di `app/services/agent_orchestrator.py`.
