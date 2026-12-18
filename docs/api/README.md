# JagaRak API

Folder ini menyimpan kontrak API backend dan contoh response:

- `openapi.json` adalah spesifikasi OpenAPI backend.
- [`src/mocks/sample_responses.json`](../../src/mocks/sample_responses.json) berisi contoh request/response yang juga dipakai langsung sebagai fixture mode mock; token dan password demo disamarkan.

## Menghubungkan frontend ke backend

Isi `.env.local` di root aplikasi:

```env
VITE_API_BASE_URL=http://127.0.0.1:8000/api/v1
VITE_USE_MOCK=false
```

Pastikan backend berjalan di alamat tersebut sebelum menjalankan frontend. Login backend memakai email dan password yang disediakan oleh pengelola backend.

Untuk kembali ke data dummy lokal, atur `VITE_USE_MOCK=true`. Restart server Vite setelah mengganti environment variable.

Frontend membaca response dari fixture terpusat di `src/mocks/handlers.ts` saat mode mock aktif, lalu adapter tiap fitur menyesuaikan nama field dan bentuk response ke model UI. Fixture dimuat secara lazy supaya tidak masuk ke bundle awal mode backend. Jika kontrak backend berubah, perbarui spesifikasi ini, fixture, dan adapter API terkait.
