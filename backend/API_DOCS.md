# JagaRak v2 — API Documentation (Lengkap Per Endpoint)

Dokumentasi lengkap **Backend JagaRak v2 (Multi-Agent SCM)** mencakup seluruh **61 operasi endpoint** (`57` path), **5 Role Login RBAC**, alur **10 langkah Multi-Agen + SSE**, serta **Integrasi Telegram**.

## 1. 5 Akun Demo Login (`password` semua: `demo1234`)

| ID | Nama | Email | Role | `branch_id` | Singkatan |
| :--- | :--- | :--- | :--- | :---: | :---: |
| `u-01` | Sari Kusuma | `manajer@jagarak.id` | `ops_manager` | `null` | `M` |
| `u-02` | Rina Wulandari | `inventory@jagarak.id` | `inventory_staff` | `null` | `I` |
| `u-03` | Dedi Pratama | `gudang@jagarak.id` | `warehouse_staff` | `null` | `W` |
| `u-04` | Maya Anggraini | `procurement@jagarak.id` | `procurement_staff` | `null` | `P` |
| `u-05` | Agus Setiawan | `toko@jagarak.id` | `store_staff` | `b-A` | `S` |

### Format Error Seragam (`401` / `403` / `422`)
```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Peran tidak berwenang"
  }
}
```

---

## Auth

### 1. Login
**`POST /api/v1/auth/login`** · Role: **Publik**

| Nama | Lokasi | Tipe | Wajib |
| :--- | :--- | :--- | :--- |
| `email` | body (JSON) | `string` | Wajib |
| `password` | body (JSON) | `string` | Wajib |

```bash
curl -X POST https://api.jagarak.id/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email": "toko@jagarak.id", "password": "demo1234"}'
```

**Response (200 OK):**
```json
{
  "access_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1LTA1Iiwicm9sZSI6InN0b3JlX3N0YWZmIiwiYnJhbmNoX2lkIjoiYi1BIiwiaWF0IjoxNzk4MTg2NDE1LCJleHAiOjE3OTgyNzI4MTV9.gXYSlW_RRXC7Hx_VU-orD1_uTKW84mKg42zTbQjzH20",
  "token_type": "bearer",
  "user": {
    "id": "u-05",
    "name": "Agus Setiawan",
    "role": "store_staff",
    "branch_id": "b-A"
  }
}
```

---

### 2. Me
**`GET /api/v1/auth/me`** · Role: **Semua role**

```bash
curl -X GET https://api.jagarak.id/api/v1/auth/me \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

**Response (200 OK):**
```json
{
  "id": "u-01",
  "name": "Sari Kusuma",
  "role": "ops_manager",
  "branch_id": null,
  "email": "manajer@jagarak.id"
}
```

---

## Master Data & Dashboard

### 3. Get Dashboard Summary
**`GET /api/v1/dashboard/summary`** · Role: **Semua (S filter cabang)**

```bash
curl -X GET https://api.jagarak.id/api/v1/dashboard/summary \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

**Response (200 OK):**
```json
{
  "stockout_count": 20,
  "critical_count": 21,
  "low_count": 20,
  "overstock_count": 21,
  "ok_count": 78,
  "pending_approvals": 0,
  "open_pos": 2,
  "branch_filter": null,
  "branch_health": [
    {
      "branch_id": "b-A",
      "branch_name": "Cabang A",
      "total_skus": 40,
      "ok_count": 20,
      "low_count": 1,
      "critical_count": 0,
      "stockout_count": 19,
      "overstock_count": 0,
      "health_score": 51.6
    },
    {
      "branch_id": "b-B",
      "branch_name": "Cabang B",
      "total_skus": 40,
      "ok_count": 20,
      "low_count": 19,
      "critical_count": 1,
      "stockout_count": 0,
      "overstock_count": 0,
      "health_score": 81.5
    }
  ]
}
```

---

### 4. List Branches
**`GET /api/v1/branches`** · Role: **Semua role**

| Nama | Lokasi | Tipe | Wajib |
| :--- | :--- | :--- | :--- |
| `q` | query | `string` | Opsional |
| `page` | query | `integer` | Opsional |
| `limit` | query | `integer` | Opsional |

```bash
curl -X GET https://api.jagarak.id/api/v1/branches \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

**Response (200 OK):**
```json
{
  "data": [
    {
      "id": "b-A",
      "code": "BR-A",
      "name": "Cabang A"
    },
    {
      "id": "b-B",
      "code": "BR-B",
      "name": "Cabang B"
    }
  ],
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 4
  }
}
```

---

### 5. List Locations
**`GET /api/v1/locations`** · Role: **Semua role**

| Nama | Lokasi | Tipe | Wajib |
| :--- | :--- | :--- | :--- |
| `q` | query | `string` | Opsional |
| `branch_id` | query | `string` | Opsional |
| `type` | query | `string` | Opsional |
| `page` | query | `integer` | Opsional |
| `limit` | query | `integer` | Opsional |

```bash
curl -X GET https://api.jagarak.id/api/v1/locations \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

**Response (200 OK):**
```json
{
  "data": [
    {
      "id": "loc-A-back",
      "branch_id": "b-A",
      "type": "backroom",
      "name": "Cabang A - Backroom"
    },
    {
      "id": "loc-A-shelf",
      "branch_id": "b-A",
      "type": "shelf",
      "name": "Cabang A - Rak Utama"
    }
  ],
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 9
  }
}
```

---

### 6. List Sectors
**`GET /api/v1/sectors`** · Role: **Semua role**

```bash
curl -X GET https://api.jagarak.id/api/v1/sectors \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

**Response (200 OK):**
```json
{
  "data": [
    {
      "id": "sec-fmcg",
      "name": "Food & Beverage"
    },
    {
      "id": "sec-home",
      "name": "Home & Personal Care"
    }
  ],
  "meta": {
    "page": 1,
    "limit": 2,
    "total": 2
  }
}
```

---

### 7. List Categories
**`GET /api/v1/categories`** · Role: **Semua role**

| Nama | Lokasi | Tipe | Wajib |
| :--- | :--- | :--- | :--- |
| `q` | query | `string` | Opsional |
| `sector_id` | query | `string` | Opsional |

```bash
curl -X GET https://api.jagarak.id/api/v1/categories \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

**Response (200 OK):**
```json
{
  "data": [
    {
      "id": "cat-beverage",
      "sector_id": "sec-fmcg",
      "name": "Minuman",
      "stock_method": "rop_safety",
      "service_level": 95,
      "default_lead_time_days": 2,
      "pack_size": 24,
      "moq": 48,
      "po_threshold": 5000000
    },
    {
      "id": "cat-clean",
      "sector_id": "sec-home",
      "name": "Kebersihan",
      "stock_method": "min_max",
      "service_level": 90,
      "default_lead_time_days": 4,
      "pack_size": 12,
      "moq": 24,
      "po_threshold": 5000000
    }
  ],
  "meta": {
    "page": 1,
    "limit": 6,
    "total": 6
  }
}
```

---

### 8. Preview Category Change
**`POST /api/v1/categories/{category_id}/preview`** · Role: **M (ops_manager)**

| Nama | Lokasi | Tipe | Wajib |
| :--- | :--- | :--- | :--- |
| `category_id` | path | `string` | Wajib |
| `name` | body (JSON) | `string` | Opsional |
| `stock_method` | body (JSON) | `string` | Opsional |
| `service_level` | body (JSON) | `integer` | Opsional |
| `default_lead_time_days` | body (JSON) | `integer` | Opsional |
| `pack_size` | body (JSON) | `integer` | Opsional |
| `moq` | body (JSON) | `integer` | Opsional |
| `po_threshold` | body (JSON) | `integer` | Opsional |

```bash
curl -X POST https://api.jagarak.id/api/v1/categories/cat-instant/preview \
  -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"service_level": 99, "default_lead_time_days": 5}'
```

**Response (200 OK):**
```json
{
  "category_id": "cat-instant",
  "simulated_params": {
    "service_level": 99,
    "default_lead_time_days": 5
  },
  "affected_shelf_items": 16,
  "avg_rop_before": 24.3,
  "avg_rop_after": 41.3,
  "status_changes_count": 9,
  "status_changes": [
    {
      "product_id": "p-001",
      "product_name": "Mie Goreng",
      "location_id": "loc-A-shelf",
      "old_rop": 36,
      "new_rop": 62,
      "old_status": "low",
      "new_status": "critical"
    },
    {
      "product_id": "p-001",
      "product_name": "Mie Goreng",
      "location_id": "loc-B-shelf",
      "old_rop": 31,
      "new_rop": 54,
      "old_status": "low",
      "new_status": "critical"
    }
  ]
}
```

---

### 9. Update Category
**`PATCH /api/v1/categories/{category_id}`** · Role: **M (ops_manager)**

| Nama | Lokasi | Tipe | Wajib |
| :--- | :--- | :--- | :--- |
| `category_id` | path | `string` | Wajib |
| `name` | body (JSON) | `string` | Opsional |
| `stock_method` | body (JSON) | `string` | Opsional |
| `service_level` | body (JSON) | `integer` | Opsional |
| `default_lead_time_days` | body (JSON) | `integer` | Opsional |
| `pack_size` | body (JSON) | `integer` | Opsional |
| `moq` | body (JSON) | `integer` | Opsional |
| `po_threshold` | body (JSON) | `integer` | Opsional |

```bash
curl -X PATCH https://api.jagarak.id/api/v1/categories/cat-instant \
  -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"service_level": 95}'
```

**Response (200 OK):**
```json
{
  "id": "cat-instant",
  "sector_id": "sec-fmcg",
  "name": "Makanan Instan",
  "stock_method": "rop_safety",
  "service_level": 95,
  "default_lead_time_days": 3,
  "pack_size": 40,
  "moq": 80,
  "po_threshold": 5000000,
  "recalculated_inventory": 36
}
```

---

### 10. List Products
**`GET /api/v1/products`** · Role: **Semua role**

| Nama | Lokasi | Tipe | Wajib |
| :--- | :--- | :--- | :--- |
| `q` | query | `string` | Opsional |
| `category_id` | query | `string` | Opsional |
| `page` | query | `integer` | Opsional |
| `limit` | query | `integer` | Opsional |

```bash
curl -X GET https://api.jagarak.id/api/v1/products \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

**Response (200 OK):**
```json
{
  "data": [
    {
      "id": "p-001",
      "sku": "SKU-001",
      "name": "Mie Goreng",
      "category_id": "cat-instant",
      "unit": "pcs",
      "cost_price": 2800,
      "sell_price": 3500
    },
    {
      "id": "p-002",
      "sku": "SKU-002",
      "name": "Kopi Sachet",
      "category_id": "cat-beverage",
      "unit": "renceng",
      "cost_price": 12500,
      "sell_price": 15000
    }
  ],
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 40
  }
}
```

---

### 11. Create Product
**`POST /api/v1/products`** · Role: **M (ops_manager)**

| Nama | Lokasi | Tipe | Wajib |
| :--- | :--- | :--- | :--- |
| `sku` | body (JSON) | `string` | Wajib |
| `name` | body (JSON) | `string` | Wajib |
| `category_id` | body (JSON) | `string` | Wajib |
| `unit` | body (JSON) | `string` | Opsional |
| `cost_price` | body (JSON) | `integer` | Wajib |
| `sell_price` | body (JSON) | `integer` | Wajib |

```bash
curl -X POST https://api.jagarak.id/api/v1/products \
  -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"sku": "SKU-901", "name": "Snack Demo", "category_id": "cat-snack", "unit": "pack", "cost_price": 6000, "sell_price": 8000}'
```

**Response (201 Created):**
```json
{
  "id": "7046f60d-5d91-42e8-8644-9b19a1a7add3",
  "sku": "SKU-901",
  "name": "Snack Demo",
  "category_id": "cat-snack",
  "unit": "pack",
  "cost_price": 6000,
  "sell_price": 8000
}
```

---

### 12. Update Product
**`PATCH /api/v1/products/{product_id}`** · Role: **M (ops_manager)**

| Nama | Lokasi | Tipe | Wajib |
| :--- | :--- | :--- | :--- |
| `product_id` | path | `string` | Wajib |
| `sku` | body (JSON) | `string` | Opsional |
| `name` | body (JSON) | `string` | Opsional |
| `category_id` | body (JSON) | `string` | Opsional |
| `unit` | body (JSON) | `string` | Opsional |
| `cost_price` | body (JSON) | `integer` | Opsional |
| `sell_price` | body (JSON) | `integer` | Opsional |

```bash
curl -X PATCH https://api.jagarak.id/api/v1/products/7046f60d-5d91-42e8-8644-9b19a1a7add3 \
  -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"sell_price": 8500}'
```

**Response (200 OK):**
```json
{
  "id": "7046f60d-5d91-42e8-8644-9b19a1a7add3",
  "sku": "SKU-901",
  "name": "Snack Demo",
  "category_id": "cat-snack",
  "unit": "pack",
  "cost_price": 6000,
  "sell_price": 8500
}
```

---

### 13. List Suppliers
**`GET /api/v1/suppliers`** · Role: **Semua role**

| Nama | Lokasi | Tipe | Wajib |
| :--- | :--- | :--- | :--- |
| `q` | query | `string` | Opsional |
| `page` | query | `integer` | Opsional |
| `limit` | query | `integer` | Opsional |

```bash
curl -X GET https://api.jagarak.id/api/v1/suppliers \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

**Response (200 OK):**
```json
{
  "data": [
    {
      "id": "sup-01",
      "name": "PT Sumber Pangan",
      "reliability_score": 0.91
    },
    {
      "id": "sup-02",
      "name": "CV Mitra Kopi",
      "reliability_score": 0.85
    }
  ],
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 4
  }
}
```

---

### 14. Create Supplier
**`POST /api/v1/suppliers`** · Role: **M (ops_manager)**

| Nama | Lokasi | Tipe | Wajib |
| :--- | :--- | :--- | :--- |
| `name` | body (JSON) | `string` | Wajib |
| `reliability_score` | body (JSON) | `number` | Opsional |

```bash
curl -X POST https://api.jagarak.id/api/v1/suppliers \
  -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"name": "CV Distribusi Demo", "reliability_score": 0.89}'
```

**Response (201 Created):**
```json
{
  "id": "a9d42ae3-b32e-4cdc-8d27-4f4dcd61bceb",
  "name": "CV Distribusi Demo",
  "reliability_score": 0.89
}
```

---

### 15. Update Supplier
**`PATCH /api/v1/suppliers/{supplier_id}`** · Role: **M (ops_manager)**

| Nama | Lokasi | Tipe | Wajib |
| :--- | :--- | :--- | :--- |
| `supplier_id` | path | `string` | Wajib |
| `name` | body (JSON) | `string` | Opsional |
| `reliability_score` | body (JSON) | `number` | Opsional |

```bash
curl -X PATCH https://api.jagarak.id/api/v1/suppliers/a9d42ae3-b32e-4cdc-8d27-4f4dcd61bceb \
  -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"reliability_score": 0.93}'
```

**Response (200 OK):**
```json
{
  "id": "a9d42ae3-b32e-4cdc-8d27-4f4dcd61bceb",
  "name": "CV Distribusi Demo",
  "reliability_score": 0.93
}
```

---

## Inventory, Sales & Stock Count

### 16. List Inventory
**`GET /api/v1/inventory`** · Role: **Semua (S filter cabang)**

| Nama | Lokasi | Tipe | Wajib |
| :--- | :--- | :--- | :--- |
| `branch_id` | query | `string` | Opsional |
| `location_id` | query | `string` | Opsional |
| `location_type` | query | `string` | Opsional |
| `category_id` | query | `string` | Opsional |
| `status` | query | `string` | Opsional |
| `q` | query | `string` | Opsional |
| `page` | query | `integer` | Opsional |
| `limit` | query | `integer` | Opsional |

```bash
curl -X GET https://api.jagarak.id/api/v1/inventory \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

**Response (200 OK):**
```json
{
  "data": [
    {
      "product_id": "p-001",
      "product_sku": "SKU-001",
      "product_name": "Mie Goreng",
      "category_id": "cat-instant",
      "category_name": "Makanan Instan",
      "location_id": "loc-A-shelf",
      "location_name": "Cabang A - Rak Utama",
      "location_type": "shelf",
      "branch_id": "b-A",
      "branch_name": "Cabang A",
      "on_hand": 18,
      "on_order": 0,
      "min_level": 18,
      "max_level": 104,
      "safety_stock": 7,
      "rop": 36,
      "status": "low"
    },
    {
      "product_id": "p-001",
      "product_sku": "SKU-001",
      "product_name": "Mie Goreng",
      "category_id": "cat-instant",
      "category_name": "Makanan Instan",
      "location_id": "loc-B-shelf",
      "location_name": "Cabang B - Rak Utama",
      "location_type": "shelf",
      "branch_id": "b-B",
      "branch_name": "Cabang B",
      "on_hand": 22,
      "on_order": 0,
      "min_level": 16,
      "max_level": 94,
      "safety_stock": 5,
      "rop": 32,
      "status": "low"
    }
  ],
  "meta": {
    "page": 1,
    "limit": 5,
    "total": 160
  }
}
```

---

### 17. Get Inventory Detail
**`GET /api/v1/inventory/{product_id}/{location_id}`** · Role: **Semua (S cabang sendiri)**

| Nama | Lokasi | Tipe | Wajib |
| :--- | :--- | :--- | :--- |
| `product_id` | path | `string` | Wajib |
| `location_id` | path | `string` | Wajib |

```bash
curl -X GET https://api.jagarak.id/api/v1/inventory/p-001/loc-A-shelf \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

**Response (200 OK):**
```json
{
  "item": {
    "product_id": "p-001",
    "product_sku": "SKU-001",
    "product_name": "Mie Goreng",
    "category_id": "cat-instant",
    "category_name": "Makanan Instan",
    "location_id": "loc-A-shelf",
    "location_name": "Cabang A - Rak Utama",
    "location_type": "shelf",
    "branch_id": "b-A",
    "branch_name": "Cabang A",
    "on_hand": 18,
    "on_order": 0,
    "min_level": 18,
    "max_level": 104,
    "safety_stock": 7,
    "rop": 36,
    "status": "low"
  },
  "forecast": {
    "avg_daily": 9.72,
    "sigma": 2.45,
    "service_level": 95,
    "z_score": 1.65,
    "lead_time_days": 3,
    "safety_stock": 7,
    "rop": 36,
    "target_max": 104,
    "forecast_14d": 136,
    "days_to_stockout": 1.9
  },
  "movements": [
    {
      "id": "ec93b850-f20d-4b5f-b4eb-e83e3e5708b0",
      "type": "sale",
      "qty": -9,
      "ref_type": "pos",
      "ref_id": null,
      "actor_type": "system",
      "actor_id": null,
      "created_at": "2026-12-25T11:13:25+07:00"
    }
  ],
  "supplier_options": [
    {
      "supplier_id": "sup-01",
      "supplier_name": "PT Sumber Pangan",
      "unit_price": 2800,
      "lead_time_days": 3,
      "moq": 80,
      "reliability": 0.91,
      "score": 0.982,
      "score_breakdown": {
        "price_score": 1.0,
        "lead_time_score": 1.0,
        "reliability_score": 0.91,
        "moq_fit_score": 1.0,
        "weights": {
          "price": 0.4,
          "lead_time": 0.3,
          "reliability": 0.2,
          "moq_fit": 0.1
        }
      }
    },
    {
      "supplier_id": "sup-02",
      "supplier_name": "CV Mitra Kopi",
      "unit_price": 2950,
      "lead_time_days": 4,
      "moq": 160,
      "reliability": 0.81,
      "score": 0.706,
      "score_breakdown": {
        "price_score": 0.7,
        "lead_time_score": 0.7,
        "reliability_score": 0.81,
        "moq_fit_score": 0.537,
        "weights": {
          "price": 0.4,
          "lead_time": 0.3,
          "reliability": 0.2,
          "moq_fit": 0.1
        }
      }
    }
  ]
}
```

---

### 18. List Stock Movements
**`GET /api/v1/stock-movements`** · Role: **Semua role**

| Nama | Lokasi | Tipe | Wajib |
| :--- | :--- | :--- | :--- |
| `product_id` | query | `string` | Opsional |
| `location_id` | query | `string` | Opsional |
| `type` | query | `string` | Opsional |
| `from` | query | `string` | Opsional |
| `to` | query | `string` | Opsional |
| `page` | query | `integer` | Opsional |
| `limit` | query | `integer` | Opsional |

```bash
curl -X GET https://api.jagarak.id/api/v1/stock-movements \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

**Response (200 OK):**
```json
{
  "data": [
    {
      "id": "ec93b850-f20d-4b5f-b4eb-e83e3e5708b0",
      "product_id": "p-001",
      "product_name": "Mie Goreng",
      "location_id": "loc-A-shelf",
      "location_name": "Cabang A - Rak Utama",
      "type": "sale",
      "qty": -9,
      "ref_type": "pos",
      "ref_id": null,
      "actor_type": "system",
      "actor_id": null,
      "created_at": "2026-12-25T11:13:25+07:00"
    }
  ],
  "meta": {
    "page": 1,
    "limit": 5,
    "total": 1
  }
}
```

---

### 19. Get Sales Daily
**`GET /api/v1/sales/daily`** · Role: **Semua role**

| Nama | Lokasi | Tipe | Wajib |
| :--- | :--- | :--- | :--- |
| `product_id` | query | `string` | Opsional |
| `branch_id` | query | `string` | Opsional |
| `days` | query | `integer` | Opsional |

```bash
curl -X GET https://api.jagarak.id/api/v1/sales/daily?product_id=p-001&branch_id=b-A&days=7 \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

**Response (200 OK):**
```json
{
  "data": [
    {
      "date": "2026-12-19",
      "qty": 15
    },
    {
      "date": "2026-12-20",
      "qty": 11
    }
  ]
}
```

---

### 20. Create Stock Count
**`POST /api/v1/stock-counts`** · Role: **M, I**

| Nama | Lokasi | Tipe | Wajib |
| :--- | :--- | :--- | :--- |
| `location_id` | body (JSON) | `string` | Wajib |

```bash
curl -X POST https://api.jagarak.id/api/v1/stock-counts \
  -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"location_id": "loc-A-shelf"}'
```

**Response (201 Created):**
```json
{
  "id": "7d02c45e-33a9-47bb-9b38-9d72448b7f26",
  "location_id": "loc-A-shelf",
  "status": "draft",
  "created_at": "2026-12-25T15:13:37+07:00"
}
```

---

### 21. Add Stock Count Item
**`POST /api/v1/stock-counts/{count_id}/items`** · Role: **M, I**

| Nama | Lokasi | Tipe | Wajib |
| :--- | :--- | :--- | :--- |
| `count_id` | path | `string` | Wajib |
| `product_id` | body (JSON) | `string` | Wajib |
| `counted_qty` | body (JSON) | `integer` | Wajib |

```bash
curl -X POST https://api.jagarak.id/api/v1/stock-counts/7d02c45e-33a9-47bb-9b38-9d72448b7f26/items \
  -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"product_id": "p-001", "counted_qty": 15}'
```

**Response (200 OK):**
```json
{
  "count_id": "7d02c45e-33a9-47bb-9b38-9d72448b7f26",
  "product_id": "p-001",
  "system_qty": 18,
  "counted_qty": 15,
  "variance": -3
}
```

---

### 22. Submit Stock Count
**`POST /api/v1/stock-counts/{count_id}/submit`** · Role: **M, I**

| Nama | Lokasi | Tipe | Wajib |
| :--- | :--- | :--- | :--- |
| `count_id` | path | `string` | Wajib |

```bash
curl -X POST https://api.jagarak.id/api/v1/stock-counts/7d02c45e-33a9-47bb-9b38-9d72448b7f26/submit \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

**Response (200 OK):**
```json
{
  "id": "7d02c45e-33a9-47bb-9b38-9d72448b7f26",
  "status": "submitted",
  "items_count": 1,
  "pending_action_ids": [
    "5ac67146-4fc7-46c5-ab8b-64f1a29df3f3"
  ]
}
```

---

## Approvals

### 23. List Approvals
**`GET /api/v1/approvals`** · Role: **M, P (filter can_decide)**

| Nama | Lokasi | Tipe | Wajib |
| :--- | :--- | :--- | :--- |
| `status` | query | `string` | Opsional |
| `run_id` | query | `string` | Opsional |
| `page` | query | `integer` | Opsional |
| `limit` | query | `integer` | Opsional |

```bash
curl -X GET https://api.jagarak.id/api/v1/approvals \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

**Response (200 OK):**
```json
{
  "data": [
    {
      "id": "1072f32f-e496-4d67-a482-3da210b72bfe",
      "run_id": "68fbf3eb-b2ce-42b1-8813-3a5e20cfb544",
      "brief_item_id": "67d39ad2-40f8-4e7b-8748-d815bbd9547a",
      "action_type": "purchase_order",
      "payload_json": {
        "pr_id": "a51f63a6-aee5-4008-8488-c21e9d69ec81",
        "supplier_id": "sup-01",
        "supplier_name": "PT Sumber Pangan",
        "delivery_location_id": "loc-wh",
        "items": [
          {
            "product_id": "p-001",
            "product_name": "Mie Goreng",
            "qty": 120,
            "unit_price": 2800
          }
        ],
        "total": 336000
      },
      "risk": "medium",
      "required_role": "procurement_staff",
      "status": "pending",
      "decided_by": null,
      "decision_note": null,
      "decided_at": null,
      "expires_at": "2026-12-26T15:13:37+07:00",
      "idempotency_key": "run-68fbf3eb-b2ce-42b1-8813-3a5e20cfb544-po-2-p-001-sup-01"
    },
    {
      "id": "018ce81a-3918-4344-ac36-4bf346e20d6f",
      "run_id": "68fbf3eb-b2ce-42b1-8813-3a5e20cfb544",
      "brief_item_id": "40e76b03-e145-4eeb-a10b-774e8e220d6b",
      "action_type": "stock_transfer",
      "payload_json": {
        "from_location_id": "loc-wh",
        "to_location_id": "loc-C-shelf",
        "items": [
          {
            "product_id": "p-002",
            "qty": 120
          }
        ]
      },
      "risk": "medium",
      "required_role": "procurement_staff",
      "status": "pending",
      "decided_by": null,
      "decision_note": null,
      "decided_at": null,
      "expires_at": "2026-12-26T15:13:37+07:00",
      "idempotency_key": "run-68fbf3eb-b2ce-42b1-8813-3a5e20cfb544-tr-1-p-002-b-C"
    }
  ],
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 3
  }
}
```

---

### 24. Get Approval
**`GET /api/v1/approvals/{approval_id}`** · Role: **M, P**

| Nama | Lokasi | Tipe | Wajib |
| :--- | :--- | :--- | :--- |
| `approval_id` | path | `string` | Wajib |

```bash
curl -X GET https://api.jagarak.id/api/v1/approvals/1072f32f-e496-4d67-a482-3da210b72bfe \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

**Response (200 OK):**
```json
{
  "id": "1072f32f-e496-4d67-a482-3da210b72bfe",
  "run_id": "68fbf3eb-b2ce-42b1-8813-3a5e20cfb544",
  "brief_item_id": "67d39ad2-40f8-4e7b-8748-d815bbd9547a",
  "action_type": "purchase_order",
  "payload_json": {
    "pr_id": "a51f63a6-aee5-4008-8488-c21e9d69ec81",
    "supplier_id": "sup-01",
    "supplier_name": "PT Sumber Pangan",
    "delivery_location_id": "loc-wh",
    "items": [
      {
        "product_id": "p-001",
        "product_name": "Mie Goreng",
        "qty": 120,
        "unit_price": 2800
      }
    ],
    "total": 336000
  },
  "risk": "medium",
  "required_role": "procurement_staff",
  "status": "pending",
  "decided_by": null,
  "decision_note": null,
  "decided_at": null,
  "expires_at": "2026-12-26T15:13:37+07:00",
  "idempotency_key": "run-68fbf3eb-b2ce-42b1-8813-3a5e20cfb544-po-2-p-001-sup-01"
}
```

---

### 25. Approve Item
**`POST /api/v1/approvals/{approval_id}/approve`** · Role: **M, P (can_decide)**

| Nama | Lokasi | Tipe | Wajib |
| :--- | :--- | :--- | :--- |
| `approval_id` | path | `string` | Wajib |
| `note` | body (JSON) | `string` | Opsional |

```bash
curl -X POST https://api.jagarak.id/api/v1/approvals/pa-doc-app/approve \
  -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"note": "Sesuai bukti"}'
```

**Response (200 OK):**
```json
{
  "status": "approved",
  "result": {
    "movement_id": "0c24bf80-1e4f-4402-8788-54007dfd1957",
    "new_on_hand": 20,
    "status": "low"
  },
  "approval": {
    "id": "pa-doc-app",
    "run_id": null,
    "brief_item_id": null,
    "action_type": "stock_adjustment",
    "payload_json": {
      "product_id": "p-001",
      "location_id": "loc-A-shelf",
      "delta": 2,
      "reason": "Sample approve"
    },
    "risk": "medium",
    "required_role": "ops_manager",
    "status": "approved",
    "decided_by": "u-01",
    "decision_note": "Sesuai bukti",
    "decided_at": "2026-12-25T15:13:38+07:00",
    "expires_at": "2026-12-26T15:13:38+07:00",
    "idempotency_key": "doc-pa-doc-app"
  }
}
```

---

### 26. Modify Item
**`POST /api/v1/approvals/{approval_id}/modify`** · Role: **M, P (can_decide)**

| Nama | Lokasi | Tipe | Wajib |
| :--- | :--- | :--- | :--- |
| `approval_id` | path | `string` | Wajib |
| `payload` | body (JSON) | `object` | Wajib |
| `note` | body (JSON) | `string` | Opsional |

```bash
curl -X POST https://api.jagarak.id/api/v1/approvals/pa-doc-mod/modify \
  -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"payload": {"items": [{"product_id": "p-001", "qty": 80, "unit_price": 2800}]}, "note": "Tambah stok"}'
```

**Response (200 OK):**
```json
{
  "status": "modified",
  "result": {
    "po_id": "3e46dc3c-eeb5-4761-91f3-bf419eba959f",
    "status": "sent",
    "total": 224000,
    "task_id": null
  },
  "approval": {
    "id": "pa-doc-mod",
    "run_id": null,
    "brief_item_id": null,
    "action_type": "purchase_order",
    "payload_json": {
      "supplier_id": "sup-01",
      "delivery_location_id": "loc-wh",
      "items": [
        {
          "product_id": "p-001",
          "qty": 80,
          "unit_price": 2800
        }
      ],
      "total": 224000
    },
    "risk": "medium",
    "required_role": "procurement_staff",
    "status": "modified",
    "decided_by": "u-04",
    "decision_note": "Tambah stok",
    "decided_at": "2026-12-25T15:13:38+07:00",
    "expires_at": "2026-12-26T15:13:38+07:00",
    "idempotency_key": "doc-pa-doc-mod"
  }
}
```

---

### 27. Reject Item
**`POST /api/v1/approvals/{approval_id}/reject`** · Role: **M, P (can_decide)**

| Nama | Lokasi | Tipe | Wajib |
| :--- | :--- | :--- | :--- |
| `approval_id` | path | `string` | Wajib |
| `reason` | body (JSON) | `string` | Wajib |

```bash
curl -X POST https://api.jagarak.id/api/v1/approvals/pa-doc-rej/reject \
  -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"reason": "Stok cabang masih mencukupi"}'
```

**Response (200 OK):**
```json
{
  "status": "rejected",
  "approval": {
    "id": "pa-doc-rej",
    "run_id": null,
    "brief_item_id": null,
    "action_type": "stock_transfer",
    "payload_json": {
      "from_location_id": "loc-wh",
      "to_location_id": "loc-A-shelf",
      "items": [
        {
          "product_id": "p-001",
          "qty": 10
        }
      ]
    },
    "risk": "medium",
    "required_role": "procurement_staff",
    "status": "rejected",
    "decided_by": "u-04",
    "decision_note": "Stok cabang masih mencukupi",
    "decided_at": "2026-12-25T15:13:38+07:00",
    "expires_at": "2026-12-26T15:13:38+07:00",
    "idempotency_key": "doc-pa-doc-rej"
  }
}
```

---

## Procurement & Webhook

### 28. List Purchase Requisitions
**`GET /api/v1/purchase-requisitions`** · Role: **M, W, P**

| Nama | Lokasi | Tipe | Wajib |
| :--- | :--- | :--- | :--- |
| `status` | query | `string` | Opsional |
| `page` | query | `integer` | Opsional |
| `limit` | query | `integer` | Opsional |

```bash
curl -X GET https://api.jagarak.id/api/v1/purchase-requisitions \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

**Response (200 OK):**
```json
{
  "data": [
    {
      "id": "a51f63a6-aee5-4008-8488-c21e9d69ec81",
      "run_id": "68fbf3eb-b2ce-42b1-8813-3a5e20cfb544",
      "status": "open",
      "reason": "Kekurangan stok Mie Goreng (Cabang A)",
      "created_at": "2026-12-25T15:13:37+07:00"
    },
    {
      "id": "pr-001",
      "run_id": null,
      "status": "converted",
      "reason": "Restock stok gudang pusat untuk produk fast-moving",
      "created_at": "2026-12-23T15:13:25+07:00"
    }
  ],
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 2
  }
}
```

---

### 29. List Purchase Orders
**`GET /api/v1/purchase-orders`** · Role: **M, W, P**

| Nama | Lokasi | Tipe | Wajib |
| :--- | :--- | :--- | :--- |
| `status` | query | `string` | Opsional |
| `supplier_id` | query | `string` | Opsional |
| `page` | query | `integer` | Opsional |
| `limit` | query | `integer` | Opsional |

```bash
curl -X GET https://api.jagarak.id/api/v1/purchase-orders \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

**Response (200 OK):**
```json
{
  "data": [
    {
      "id": "3e46dc3c-eeb5-4761-91f3-bf419eba959f",
      "pr_id": null,
      "supplier_id": "sup-01",
      "supplier_name": "PT Sumber Pangan",
      "delivery_location_id": "loc-wh",
      "status": "sent",
      "total": 224000,
      "items_count": 1,
      "eta": "2026-12-28T15:13:38+07:00",
      "sent_at": "2026-12-25T15:13:38+07:00"
    },
    {
      "id": "po-0411",
      "pr_id": null,
      "supplier_id": "sup-02",
      "supplier_name": "CV Mitra Kopi",
      "delivery_location_id": "loc-wh",
      "status": "confirmed",
      "total": 860000,
      "items_count": 1,
      "eta": "2026-12-27T15:13:25+07:00",
      "sent_at": "2026-12-24T15:13:25+07:00"
    }
  ],
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 3
  }
}
```

---

### 30. Get Purchase Order Detail
**`GET /api/v1/purchase-orders/{po_id}`** · Role: **M, W, P**

| Nama | Lokasi | Tipe | Wajib |
| :--- | :--- | :--- | :--- |
| `po_id` | path | `string` | Wajib |

```bash
curl -X GET https://api.jagarak.id/api/v1/purchase-orders/po-0411 \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

**Response (200 OK):**
```json
{
  "po": {
    "id": "po-0411",
    "pr_id": null,
    "supplier_id": "sup-02",
    "supplier_name": "CV Mitra Kopi",
    "delivery_location_id": "loc-wh",
    "status": "confirmed",
    "total": 860000,
    "eta": "2026-12-27T15:13:25+07:00",
    "sent_at": "2026-12-24T15:13:25+07:00"
  },
  "items": [
    {
      "product_id": "p-010",
      "product_sku": "SKU-010",
      "product_name": "Air Mineral 600 ml",
      "qty": 390,
      "unit_price": 2200,
      "subtotal": 858000
    }
  ],
  "events": [
    {
      "id": "f52d6445-d21a-49df-9c36-ed45c3d7caa2",
      "status": "sent",
      "actor_type": "user",
      "note": "Dikirim ke CV Mitra Kopi",
      "created_at": "2026-12-24T15:13:25+07:00"
    },
    {
      "id": "2ef0715c-7d7e-43ab-9801-1d303119819f",
      "status": "confirmed",
      "actor_type": "supplier",
      "note": "Dikonfirmasi supplier",
      "created_at": "2026-12-25T07:13:25+07:00"
    }
  ]
}
```

---

### 31. Supplier Webhook
**`POST /api/v1/webhooks/supplier`** · Role: **Simulator (X-Signature HMAC)**

| Nama | Lokasi | Tipe | Wajib |
| :--- | :--- | :--- | :--- |
| `X-Signature` | header | `string` | Opsional |

```bash
curl -X POST https://api.jagarak.id/api/v1/webhooks/supplier \
  -H "X-Signature: YOUR_HMAC_SHA256" \
  -H "Content-Type: application/json" \
  -d '{"po_id": "po-0411", "status": "shipped"}'
```

**Response (200 OK):**
```json
{
  "status": "ok",
  "po_id": "po-0411",
  "po_status": "shipped",
  "eta": "2026-12-27T15:13:25+07:00"
}
```

---

### 32. Create Goods Receipt
**`POST /api/v1/purchase-orders/{po_id}/goods-receipts`** · Role: **W (warehouse_staff)**

| Nama | Lokasi | Tipe | Wajib |
| :--- | :--- | :--- | :--- |
| `po_id` | path | `string` | Wajib |
| `items` | body (JSON) | `array[GoodsReceiptItemIn]` | Wajib |
| `notes` | body (JSON) | `string` | Opsional |

```bash
curl -X POST https://api.jagarak.id/api/v1/purchase-orders/po-0411/goods-receipts \
  -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"items": [{"product_id": "p-010", "qty_received": 380, "condition": "good"}], "notes": "Kurang 10"}'
```

**Response (200 OK):**
```json
{
  "receipt": {
    "id": "1f6e36fe-c327-4ac0-a9ed-037c879af864",
    "po_id": "po-0411",
    "po_status": "partially_received",
    "discrepancy": true,
    "created_at": "2026-12-25T15:13:39+07:00"
  },
  "discrepancy": {
    "items": [
      {
        "product_id": "p-010",
        "product_name": "Air Mineral 600 ml",
        "qty_ordered": 390,
        "qty_received": 380,
        "delta": -10,
        "condition": "good"
      }
    ],
    "approval_id": "b6acd4c4-6981-4b48-a218-33d4c36f54dd"
  }
}
```

---

## Transfers & Store Ops

### 33. List Transfers
**`GET /api/v1/transfers`** · Role: **M, W, P, S (S filter cabang)**

| Nama | Lokasi | Tipe | Wajib |
| :--- | :--- | :--- | :--- |
| `status` | query | `string` | Opsional |
| `page` | query | `integer` | Opsional |
| `limit` | query | `integer` | Opsional |

```bash
curl -X GET https://api.jagarak.id/api/v1/transfers \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

**Response (200 OK):**
```json
{
  "data": [
    {
      "id": "tr-209",
      "from_location_id": "loc-wh",
      "from_location_name": "Gudang Pusat",
      "to_location_id": "loc-B-shelf",
      "to_location_name": "Cabang B - Rak Utama",
      "to_branch_id": "b-B",
      "status": "approved",
      "action_id": null,
      "items": [
        {
          "product_id": "p-001",
          "product_name": "Mie Goreng",
          "qty": 48,
          "qty_received": 0
        }
      ],
      "created_at": "2026-12-25T11:13:25+07:00"
    },
    {
      "id": "tr-210",
      "from_location_id": "loc-wh",
      "from_location_name": "Gudang Pusat",
      "to_location_id": "loc-D-shelf",
      "to_location_name": "Cabang D - Rak Utama",
      "to_branch_id": "b-D",
      "status": "in_transit",
      "action_id": null,
      "items": [
        {
          "product_id": "p-003",
          "product_name": "Susu UHT",
          "qty": 60,
          "qty_received": 0
        }
      ],
      "created_at": "2026-12-25T05:13:25+07:00"
    }
  ],
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 2
  }
}
```

---

### 34. Dispatch Transfer
**`POST /api/v1/transfers/{transfer_id}/dispatch`** · Role: **W (warehouse_staff)**

| Nama | Lokasi | Tipe | Wajib |
| :--- | :--- | :--- | :--- |
| `transfer_id` | path | `string` | Wajib |

```bash
curl -X POST https://api.jagarak.id/api/v1/transfers/tr-209/dispatch \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

**Response (200 OK):**
```json
{
  "id": "tr-209",
  "status": "in_transit",
  "items_count": 1
}
```

---

### 35. Receive Transfer
**`POST /api/v1/transfers/{transfer_id}/receive`** · Role: **S (cabang tujuan)**

| Nama | Lokasi | Tipe | Wajib |
| :--- | :--- | :--- | :--- |
| `transfer_id` | path | `string` | Wajib |
| `items` | body (JSON) | `array[TransferReceiveItemIn]` | Opsional |

```bash
curl -X POST https://api.jagarak.id/api/v1/transfers/TR_UUID/receive \
  -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"items": []}'
```

**Response (200 OK):**
```json
{
  "id": "TR_UUID",
  "status": "received",
  "items": [
    {
      "product_id": "p-001",
      "qty_received": 48,
      "new_on_hand": 66
    }
  ]
}
```

---

## Tasks & Notifications

### 36. List My Tasks
**`GET /api/v1/me/tasks`** · Role: **Semua (sesuai role & cabang)**

| Nama | Lokasi | Tipe | Wajib |
| :--- | :--- | :--- | :--- |
| `status` | query | `string` | Opsional |
| `page` | query | `integer` | Opsional |
| `limit` | query | `integer` | Opsional |

```bash
curl -X GET https://api.jagarak.id/api/v1/me/tasks \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

**Response (200 OK):**
```json
{
  "data": [],
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 0
  }
}
```

---

### 37. Complete Task
**`POST /api/v1/tasks/{task_id}/complete`** · Role: **Sesuai assignee_role**

| Nama | Lokasi | Tipe | Wajib |
| :--- | :--- | :--- | :--- |
| `task_id` | path | `string` | Wajib |

```bash
curl -X POST https://api.jagarak.id/api/v1/tasks/TASK_UUID/complete \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

**Response (200 OK):**
```json
{
  "task": {
    "id": "TASK_UUID",
    "type": "fill_shelf",
    "status": "done"
  },
  "moved_qty": 24,
  "run_completed": true
}
```

---

### 38. List Notifications
**`GET /api/v1/notifications`** · Role: **Semua role**

| Nama | Lokasi | Tipe | Wajib |
| :--- | :--- | :--- | :--- |
| `unread_only` | query | `boolean` | Opsional |

```bash
curl -X GET https://api.jagarak.id/api/v1/notifications \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

**Response (200 OK):**
```json
{
  "data": [
    {
      "id": "8c089d76-42f0-4799-9fc2-31446ee9b897",
      "message": "Perhatian Cabang A: Gula 1 kg habis di rak utama.",
      "read_at": null,
      "created_at": "2026-12-25T14:13:25+07:00"
    }
  ]
}
```

---

### 39. Mark Notification Read
**`POST /api/v1/notifications/{notification_id}/read`** · Role: **Semua role**

| Nama | Lokasi | Tipe | Wajib |
| :--- | :--- | :--- | :--- |
| `notification_id` | path | `string` | Wajib |

```bash
curl -X POST https://api.jagarak.id/api/v1/notifications/8c089d76-42f0-4799-9fc2-31446ee9b897/read \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

**Response (200 OK):**
```json
{
  "id": "8c089d76-42f0-4799-9fc2-31446ee9b897",
  "read_at": "2026-12-25T15:13:39+07:00"
}
```

---

## Agent AI, SSE & Brief

### 40. Create Agent Run
**`POST /api/v1/agent/runs`** · Role: **M (ops_manager)**

| Nama | Lokasi | Tipe | Wajib |
| :--- | :--- | :--- | :--- |
| `goal` | body (JSON) | `string` | Wajib |
| `trigger` | body (JSON) | `"manual" | "schedule" | "chat" | "event"` | Opsional |
| `scope` | body (JSON) | `AgentRunScopeIn` | Opsional |

```bash
curl -X POST https://api.jagarak.id/api/v1/agent/runs \
  -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"goal": "Cek stok kritis semua cabang dan susun Brief terbaik", "trigger": "manual"}'
```

**Response (202 Accepted):**
```json
{
  "run_id": "68fbf3eb-b2ce-42b1-8813-3a5e20cfb544",
  "snapshot_id": "e9098831-5003-4949-8bf1-38951e922b26",
  "status": "queued"
}
```

---

### 41. List Agent Runs
**`GET /api/v1/agent/runs`** · Role: **M, I, P**

| Nama | Lokasi | Tipe | Wajib |
| :--- | :--- | :--- | :--- |
| `page` | query | `integer` | Opsional |
| `limit` | query | `integer` | Opsional |

```bash
curl -X GET https://api.jagarak.id/api/v1/agent/runs \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

**Response (200 OK):**
```json
{
  "data": [
    {
      "id": "68fbf3eb-b2ce-42b1-8813-3a5e20cfb544",
      "snapshot_id": "e9098831-5003-4949-8bf1-38951e922b26",
      "goal": "Cek stok kritis semua cabang dan susun Brief terbaik",
      "trigger": "manual",
      "status": "waiting_approval",
      "completion_reason": null,
      "started_by": "u-01",
      "summary": "Menunggu persetujuan untuk 2 usulan dari 4 item Brief.",
      "created_at": "2026-12-25T15:13:37+07:00",
      "finished_at": null
    }
  ],
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 1
  }
}
```

---

### 42. Get Agent Run Detail
**`GET /api/v1/agent/runs/{run_id}`** · Role: **Semua role**

| Nama | Lokasi | Tipe | Wajib |
| :--- | :--- | :--- | :--- |
| `run_id` | path | `string` | Wajib |

```bash
curl -X GET https://api.jagarak.id/api/v1/agent/runs/68fbf3eb-b2ce-42b1-8813-3a5e20cfb544 \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

**Response (200 OK):**
```json
{
  "id": "68fbf3eb-b2ce-42b1-8813-3a5e20cfb544",
  "snapshot_id": "e9098831-5003-4949-8bf1-38951e922b26",
  "status": "waiting_approval",
  "completion_reason": null,
  "goal": "Cek stok kritis semua cabang dan susun Brief terbaik",
  "trigger": "manual",
  "summary": "Menunggu persetujuan untuk 2 usulan dari 4 item Brief.",
  "steps": [
    {
      "id": "fa33d4de-cb97-4448-bee7-5010ff986c45",
      "division": "manager",
      "tool": "snapshot.created",
      "args_json": {
        "run_id": "68fbf3eb-b2ce-42b1-8813-3a5e20cfb544",
        "step_id": "fa33d4de-cb97-4448-bee7-5010ff986c45",
        "event": "snapshot.created",
        "division": "manager",
        "ts": "2026-12-25T15:13:37+07:00",
        "snapshot_id": "e9098831-5003-4949-8bf1-38951e922b26"
      },
      "result_summary": "Snapshot e9098831 berhasil dibekukan.",
      "ok": true,
      "duration_ms": 0,
      "created_at": "2026-12-25T15:13:37+07:00"
    },
    {
      "id": "477c7efe-095e-4b83-ba09-244b00bb04b7",
      "division": "inventory",
      "tool": "division.started",
      "args_json": {
        "run_id": "68fbf3eb-b2ce-42b1-8813-3a5e20cfb544",
        "step_id": "477c7efe-095e-4b83-ba09-244b00bb04b7",
        "event": "division.started",
        "division": "inventory",
        "ts": "2026-12-25T15:13:37+07:00"
      },
      "result_summary": "Divisi inventory mulai menganalisis snapshot.",
      "ok": true,
      "duration_ms": 0,
      "created_at": "2026-12-25T15:13:37+07:00"
    }
  ],
  "division_reports_count": 12,
  "pending_approvals": [
    {
      "id": "018ce81a-3918-4344-ac36-4bf346e20d6f",
      "run_id": "68fbf3eb-b2ce-42b1-8813-3a5e20cfb544",
      "brief_item_id": "40e76b03-e145-4eeb-a10b-774e8e220d6b",
      "action_type": "stock_transfer",
      "payload_json": {
        "from_location_id": "loc-wh",
        "to_location_id": "loc-C-shelf",
        "items": [
          {
            "product_id": "p-002",
            "qty": 120
          }
        ]
      },
      "risk": "medium",
      "required_role": "procurement_staff",
      "status": "pending",
      "decided_by": null,
      "decision_note": null,
      "decided_at": null,
      "expires_at": "2026-12-26T15:13:37+07:00",
      "idempotency_key": "run-68fbf3eb-b2ce-42b1-8813-3a5e20cfb544-tr-1-p-002-b-C"
    },
    {
      "id": "1072f32f-e496-4d67-a482-3da210b72bfe",
      "run_id": "68fbf3eb-b2ce-42b1-8813-3a5e20cfb544",
      "brief_item_id": "67d39ad2-40f8-4e7b-8748-d815bbd9547a",
      "action_type": "purchase_order",
      "payload_json": {
        "pr_id": "a51f63a6-aee5-4008-8488-c21e9d69ec81",
        "supplier_id": "sup-01",
        "supplier_name": "PT Sumber Pangan",
        "delivery_location_id": "loc-wh",
        "items": [
          {
            "product_id": "p-001",
            "product_name": "Mie Goreng",
            "qty": 120,
            "unit_price": 2800
          }
        ],
        "total": 336000
      },
      "risk": "medium",
      "required_role": "procurement_staff",
      "status": "pending",
      "decided_by": null,
      "decision_note": null,
      "decided_at": null,
      "expires_at": "2026-12-26T15:13:37+07:00",
      "idempotency_key": "run-68fbf3eb-b2ce-42b1-8813-3a5e20cfb544-po-2-p-001-sup-01"
    }
  ],
  "created_at": "2026-12-25T15:13:37+07:00",
  "finished_at": null
}
```

---

### 43. Get Run Divisions
**`GET /api/v1/agent/runs/{run_id}/divisions`** · Role: **Semua role**

| Nama | Lokasi | Tipe | Wajib |
| :--- | :--- | :--- | :--- |
| `run_id` | path | `string` | Wajib |

```bash
curl -X GET https://api.jagarak.id/api/v1/agent/runs/68fbf3eb-b2ce-42b1-8813-3a5e20cfb544/divisions \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

**Response (200 OK):**
```json
{
  "run_id": "68fbf3eb-b2ce-42b1-8813-3a5e20cfb544",
  "divisions": {
    "inventory": [
      {
        "id": "c928c951-3761-44c3-9f83-772c29b5adfc",
        "product_id": "p-002",
        "branch_id": "b-D",
        "findings_json": {
          "product_id": "p-002",
          "product_name": "Kopi Sachet",
          "branch_id": "b-D",
          "category_id": "cat-beverage",
          "avg_daily": 11.79,
          "sigma": 2.7,
          "service_level": 95,
          "safety_stock": 6,
          "rop": 30,
          "target_max": 112,
          "forecast": 165,
          "days_to_stockout": 0.0,
          "on_hand": 0,
          "recommended_order_qty": 120
        },
        "evidence_json": [
          {
            "tool": "forecast_demand",
            "summary": "avg 11.79/hari, ROP 30, on_hand 0"
          }
        ]
      },
      {
        "id": "c7a4e440-ffc8-46e5-a308-8d94f3e71263",
        "product_id": "p-002",
        "branch_id": "b-C",
        "findings_json": {
          "product_id": "p-002",
          "product_name": "Kopi Sachet",
          "branch_id": "b-C",
          "category_id": "cat-beverage",
          "avg_daily": 12.62,
          "sigma": 2.54,
          "service_level": 95,
          "safety_stock": 6,
          "rop": 31,
          "target_max": 120,
          "forecast": 177,
          "days_to_stockout": 0.8,
          "on_hand": 10,
          "recommended_order_qty": 120
        },
        "evidence_json": [
          {
            "tool": "forecast_demand",
            "summary": "avg 12.62/hari, ROP 31, on_hand 10"
          }
        ]
      }
    ],
    "warehouse": [
      {
        "id": "aef0ae66-5df0-49db-aa59-261b841fa75e",
        "product_id": "p-002",
        "branch_id": "b-D",
        "findings_json": {
          "product_id": "p-002",
          "location_id": "loc-wh",
          "available": 404
        },
        "evidence_json": [
          {
            "tool": "get_warehouse_stock",
            "summary": "Stok gudang pusat: 404 unit"
          }
        ]
      },
      {
        "id": "d5b137c1-9862-44d1-afea-a6d469051caa",
        "product_id": "p-001",
        "branch_id": "b-A",
        "findings_json": {
          "product_id": "p-001",
          "location_id": "loc-wh",
          "available": 24
        },
        "evidence_json": [
          {
            "tool": "get_warehouse_stock",
            "summary": "Stok gudang pusat: 24 unit"
          }
        ]
      }
    ],
    "procurement": [
      {
        "id": "40fb2adc-81fb-4da5-9b35-a3ccb67f35d8",
        "product_id": "p-002",
        "branch_id": "b-D",
        "findings_json": {
          "best_supplier": {
            "supplier_id": "sup-02",
            "supplier_name": "CV Mitra Kopi",
            "unit_price": 12500,
            "lead_time_days": 2,
            "moq": 48,
            "reliability": 0.85,
            "score": 0.97,
            "score_breakdown": {
              "price_score": 1.0,
              "lead_time_score": 1.0,
              "reliability_score": 0.85,
              "moq_fit_score": 1.0,
              "weights": {
                "price": 0.4,
                "lead_time": 0.3,
                "reliability": 0.2,
                "moq_fit": 0.1
              }
            }
          },
          "open_orders": {
            "product_id": "p-002",
            "on_order": 60,
            "eta": "2026-12-26T15:13:25+07:00",
            "open_po_count": 1
          }
        },
        "evidence_json": [
          {
            "tool": "get_supplier_options",
            "summary": "Terbaik: CV Mitra Kopi (skor 0.97)"
          },
          {
            "tool": "get_open_orders",
            "summary": "on_order=60 unit"
          }
        ]
      },
      {
        "id": "ca57a436-0cb1-4ac6-9d73-ea8c98f1ca60",
        "product_id": "p-001",
        "branch_id": "b-A",
        "findings_json": {
          "best_supplier": {
            "supplier_id": "sup-01",
            "supplier_name": "PT Sumber Pangan",
            "unit_price": 2800,
            "lead_time_days": 3,
            "moq": 80,
            "reliability": 0.91,
            "score": 0.982,
            "score_breakdown": {
              "price_score": 1.0,
              "lead_time_score": 1.0,
              "reliability_score": 0.91,
              "moq_fit_score": 1.0,
              "weights": {
                "price": 0.4,
                "lead_time": 0.3,
                "reliability": 0.2,
                "moq_fit": 0.1
              }
            }
          },
          "open_orders": {
            "product_id": "p-001",
            "on_order": 0,
            "eta": null,
            "open_po_count": 0
          }
        },
        "evidence_json": [
          {
            "tool": "get_supplier_options",
            "summary": "Terbaik: PT Sumber Pangan (skor 0.982)"
          },
          {
            "tool": "get_open_orders",
            "summary": "on_order=0 unit"
          }
        ]
      }
    ],
    "store": [
      {
        "id": "9470f763-1856-4cb4-82a1-9fb09c1a0612",
        "product_id": "p-002",
        "branch_id": "b-D",
        "findings_json": {
          "sales_14d_days": 14,
          "backroom_on_hand": 48
        },
        "evidence_json": [
          {
            "tool": "get_sales_history",
            "summary": "14 hari penjualan, backroom=48 unit"
          }
        ]
      },
      {
        "id": "61b67289-5fd2-432d-b94f-581b8e20d3ec",
        "product_id": "p-002",
        "branch_id": "b-C",
        "findings_json": {
          "sales_14d_days": 14,
          "backroom_on_hand": 0
        },
        "evidence_json": [
          {
            "tool": "get_sales_history",
            "summary": "14 hari penjualan, backroom=0 unit"
          }
        ]
      }
    ]
  }
}
```

---

### 44. Stream Agent Run
**`GET /api/v1/agent/runs/{run_id}/stream`** · Role: **Semua role**

| Nama | Lokasi | Tipe | Wajib |
| :--- | :--- | :--- | :--- |
| `run_id` | path | `string` | Wajib |

```bash
curl -X GET https://api.jagarak.id/api/v1/agent/runs/{run_id}/stream \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

**Response (200 OK (text/event-stream)):**
```text
event: snapshot.created
data: {"run_id": "68fbf3eb-b2ce-42b1-8813-3a5e20cfb544", "step_id": "fa33d4de-cb97-4448-bee7-5010ff986c45", "event": "snapshot.created", "division": "manager", "ts": "2026-12-25T15:13:37+07:00", "snapshot_id": "e9098831-5003-4949-8bf1-38951e922b26"}

event: division.started
data: {"run_id": "68fbf3eb-b2ce-42b1-8813-3a5e20cfb544", "step_id": "477c7efe-095e-4b83-ba09-244b00bb04b7", "event": "division.started", "division": "inventory", "ts": "2026-12-25T15:13:37+07:00"}

event: division.started
data: {"run_id": "68fbf3eb-b2ce-42b1-8813-3a5e20cfb544", "step_id": "3ad9862f-66c4-402c-aa75-6756b443582e", "event": "division.started", "division": "warehouse", "ts": "2026-12-25T15:13:37+07:00"}

event: division.started
data: {"run_id": "68fbf3eb-b2ce-42b1-8813-3a5e20cfb544", "step_id": "c32043ac-3130-4adc-8291-a220ec59c9d7", "event": "division.started", "division": "procurement", "ts": "2026-12-25T15:13:37+07:00"}

event: division.started
data: {"run_id": "68fbf3eb-b2ce-42b1-8813-3a5e20cfb544", "step_id": "abec039a-6ec1-46d2-b6aa-947c559ab73c", "event": "division.started", "division": "store", "ts": "2026-12-25T15:13:37+07:00"}
```

---

### 45. Cancel Agent Run
**`POST /api/v1/agent/runs/{run_id}/cancel`** · Role: **M (ops_manager)**

| Nama | Lokasi | Tipe | Wajib |
| :--- | :--- | :--- | :--- |
| `run_id` | path | `string` | Wajib |

```bash
curl -X POST https://api.jagarak.id/api/v1/agent/runs/2b7856b0-01fa-49de-9f6c-fa8e636e9921/cancel \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

**Response (200 OK):**
```json
{
  "status": "cancelled"
}
```

---

### 46. Close Agent Run
**`POST /api/v1/agent/runs/{run_id}/close`** · Role: **M (ops_manager)**

| Nama | Lokasi | Tipe | Wajib |
| :--- | :--- | :--- | :--- |
| `run_id` | path | `string` | Wajib |

```bash
curl -X POST https://api.jagarak.id/api/v1/agent/runs/68fbf3eb-b2ce-42b1-8813-3a5e20cfb544/close \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

**Response (200 OK):**
```json
{
  "id": "68fbf3eb-b2ce-42b1-8813-3a5e20cfb544",
  "status": "completed",
  "completion_reason": "closed_by_manager",
  "expired_tasks": 2,
  "telegram_status": "skipped"
}
```

---

### 47. List Agents
**`GET /api/v1/agents`** · Role: **Semua role**

```bash
curl -X GET https://api.jagarak.id/api/v1/agents \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

**Response (200 OK):**
```json
{
  "data": [
    {
      "id": "ino",
      "name": "Ino",
      "division": "inventory",
      "role_title": "Inventory Agent",
      "allowed_tools": [
        "get_inventory_snapshot",
        "forecast_demand"
      ],
      "forbidden": "Tidak boleh menyetujui PO atau mengubah harga"
    },
    {
      "id": "wiro",
      "name": "Wiro",
      "division": "warehouse",
      "role_title": "Warehouse Agent",
      "allowed_tools": [
        "get_warehouse_stock",
        "propose_stock_transfer"
      ],
      "forbidden": "Tidak boleh mengubah forecast atau menyetujui PO"
    }
  ]
}
```

---

### 48. Get Brief By Run
**`GET /api/v1/briefs/{run_id}`** · Role: **M, P**

| Nama | Lokasi | Tipe | Wajib |
| :--- | :--- | :--- | :--- |
| `run_id` | path | `string` | Wajib |

```bash
curl -X GET https://api.jagarak.id/api/v1/briefs/68fbf3eb-b2ce-42b1-8813-3a5e20cfb544 \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

**Response (200 OK):**
```json
{
  "run_id": "68fbf3eb-b2ce-42b1-8813-3a5e20cfb544",
  "snapshot_id": "e9098831-5003-4949-8bf1-38951e922b26",
  "total_items": 4,
  "conflicts_count": 4,
  "by_category": {
    "Minuman": [
      {
        "id": "2627328f-a885-4f6e-806a-176f9e122ec9",
        "product_id": "p-002",
        "product_name": "Kopi Sachet",
        "branch_id": "b-D",
        "branch_name": "Cabang D",
        "category_id": "cat-beverage",
        "category_name": "Minuman",
        "conflict": true,
        "conflict_note": "Permintaan paralel dari 2 cabang untuk Kopi Sachet.",
        "plan_json": {
          "strategy": "fill_shelf",
          "needed_qty": 120,
          "product_name": "Kopi Sachet",
          "branch_name": "Cabang D"
        },
        "evidence_json": [
          {
            "tool": "forecast_demand",
            "summary": "avg 11.79/hari, ROP 30, on_hand 0"
          },
          {
            "tool": "get_warehouse_stock",
            "summary": "Stok gudang pusat: 404 unit"
          }
        ]
      },
      {
        "id": "40e76b03-e145-4eeb-a10b-774e8e220d6b",
        "product_id": "p-002",
        "product_name": "Kopi Sachet",
        "branch_id": "b-C",
        "branch_name": "Cabang C",
        "category_id": "cat-beverage",
        "category_name": "Minuman",
        "conflict": true,
        "conflict_note": "Permintaan paralel dari 2 cabang untuk Kopi Sachet.",
        "plan_json": {
          "strategy": "stock_transfer",
          "needed_qty": 120,
          "product_name": "Kopi Sachet",
          "branch_name": "Cabang C"
        },
        "evidence_json": [
          {
            "tool": "forecast_demand",
            "summary": "avg 12.62/hari, ROP 31, on_hand 10"
          },
          {
            "tool": "get_warehouse_stock",
            "summary": "Stok gudang pusat: 404 unit"
          }
        ]
      }
    ],
    "Makanan Instan": [
      {
        "id": "67d39ad2-40f8-4e7b-8748-d815bbd9547a",
        "product_id": "p-001",
        "product_name": "Mie Goreng",
        "branch_id": "b-A",
        "branch_name": "Cabang A",
        "category_id": "cat-instant",
        "category_name": "Makanan Instan",
        "conflict": true,
        "conflict_note": "Permintaan paralel dari 2 cabang untuk Mie Goreng.",
        "plan_json": {
          "strategy": "purchase_order",
          "needed_qty": 120,
          "product_name": "Mie Goreng",
          "branch_name": "Cabang A"
        },
        "evidence_json": [
          {
            "tool": "forecast_demand",
            "summary": "avg 9.72/hari, ROP 36, on_hand 18"
          },
          {
            "tool": "get_warehouse_stock",
            "summary": "Stok gudang pusat: 24 unit"
          }
        ]
      },
      {
        "id": "06f82ab5-e3b1-4205-8a07-078435946f15",
        "product_id": "p-001",
        "product_name": "Mie Goreng",
        "branch_id": "b-B",
        "branch_name": "Cabang B",
        "category_id": "cat-instant",
        "category_name": "Makanan Instan",
        "conflict": true,
        "conflict_note": "Permintaan paralel dari 2 cabang untuk Mie Goreng.",
        "plan_json": {
          "strategy": "fill_shelf",
          "needed_qty": 80,
          "product_name": "Mie Goreng",
          "branch_name": "Cabang B"
        },
        "evidence_json": [
          {
            "tool": "forecast_demand",
            "summary": "avg 8.9/hari, ROP 32, on_hand 22"
          },
          {
            "tool": "get_warehouse_stock",
            "summary": "Stok gudang pusat: 24 unit"
          }
        ]
      }
    ]
  },
  "conflicts": [
    {
      "id": "2627328f-a885-4f6e-806a-176f9e122ec9",
      "product_id": "p-002",
      "product_name": "Kopi Sachet",
      "branch_id": "b-D",
      "branch_name": "Cabang D",
      "category_id": "cat-beverage",
      "category_name": "Minuman",
      "conflict": true,
      "conflict_note": "Permintaan paralel dari 2 cabang untuk Kopi Sachet.",
      "plan_json": {
        "strategy": "fill_shelf",
        "needed_qty": 120,
        "product_name": "Kopi Sachet",
        "branch_name": "Cabang D"
      },
      "evidence_json": [
        {
          "tool": "forecast_demand",
          "summary": "avg 11.79/hari, ROP 30, on_hand 0"
        },
        {
          "tool": "get_warehouse_stock",
          "summary": "Stok gudang pusat: 404 unit"
        }
      ]
    },
    {
      "id": "40e76b03-e145-4eeb-a10b-774e8e220d6b",
      "product_id": "p-002",
      "product_name": "Kopi Sachet",
      "branch_id": "b-C",
      "branch_name": "Cabang C",
      "category_id": "cat-beverage",
      "category_name": "Minuman",
      "conflict": true,
      "conflict_note": "Permintaan paralel dari 2 cabang untuk Kopi Sachet.",
      "plan_json": {
        "strategy": "stock_transfer",
        "needed_qty": 120,
        "product_name": "Kopi Sachet",
        "branch_name": "Cabang C"
      },
      "evidence_json": [
        {
          "tool": "forecast_demand",
          "summary": "avg 12.62/hari, ROP 31, on_hand 10"
        },
        {
          "tool": "get_warehouse_stock",
          "summary": "Stok gudang pusat: 404 unit"
        }
      ]
    }
  ]
}
```

---

### 49. Get Brief Item Detail
**`GET /api/v1/briefs/items/{item_id}`** · Role: **M, P**

| Nama | Lokasi | Tipe | Wajib |
| :--- | :--- | :--- | :--- |
| `item_id` | path | `string` | Wajib |

```bash
curl -X GET https://api.jagarak.id/api/v1/briefs/items/2627328f-a885-4f6e-806a-176f9e122ec9 \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

**Response (200 OK):**
```json
{
  "id": "2627328f-a885-4f6e-806a-176f9e122ec9",
  "run_id": "68fbf3eb-b2ce-42b1-8813-3a5e20cfb544",
  "product_id": "p-002",
  "branch_id": "b-D",
  "category_id": "cat-beverage",
  "conflict": true,
  "conflict_note": "Permintaan paralel dari 2 cabang untuk Kopi Sachet.",
  "plan_json": {
    "strategy": "fill_shelf",
    "needed_qty": 120,
    "product_name": "Kopi Sachet",
    "branch_name": "Cabang D"
  },
  "evidence_json": [
    {
      "tool": "forecast_demand",
      "summary": "avg 11.79/hari, ROP 30, on_hand 0"
    },
    {
      "tool": "get_warehouse_stock",
      "summary": "Stok gudang pusat: 404 unit"
    }
  ]
}
```

---

### 50. Send Brief To Telegram
**`POST /api/v1/briefs/{run_id}/telegram`** · Role: **M, P**

| Nama | Lokasi | Tipe | Wajib |
| :--- | :--- | :--- | :--- |
| `run_id` | path | `string` | Wajib |

```bash
curl -X POST https://api.jagarak.id/api/v1/briefs/68fbf3eb-b2ce-42b1-8813-3a5e20cfb544/telegram \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

**Response (200 OK):**
```json
{
  "telegram_log_id": "c31df8ce-1e45-4a9d-9c8b-2534b83fa102",
  "status": "skipped",
  "error": "Telegram disabled or token/chat_id not configured"
}
```

---

## Audit, Telegram & Demo Tools

### 51. List Audit Logs
**`GET /api/v1/audit-logs`** · Role: **M, I, P**

| Nama | Lokasi | Tipe | Wajib |
| :--- | :--- | :--- | :--- |
| `actor` | query | `string` | Opsional |
| `entity` | query | `string` | Opsional |
| `run_id` | query | `string` | Opsional |
| `from` | query | `string` | Opsional |
| `to` | query | `string` | Opsional |
| `page` | query | `integer` | Opsional |
| `limit` | query | `integer` | Opsional |

```bash
curl -X GET https://api.jagarak.id/api/v1/audit-logs \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

**Response (200 OK):**
```json
{
  "data": [
    {
      "id": "9ee16103-89cf-4743-86c5-3988d9c20ef4",
      "run_id": null,
      "snapshot_id": null,
      "actor_type": "user",
      "actor_id": "u-03",
      "actor_role": "warehouse_staff",
      "action": "dispatch_transfer",
      "entity": "transfer",
      "entity_id": "tr-209",
      "meta_json": {
        "status": "in_transit",
        "items_count": 1
      },
      "created_at": "2026-12-25T15:13:40+07:00"
    },
    {
      "id": "f91ff35a-5f00-4557-a624-56b8d79ea181",
      "run_id": null,
      "snapshot_id": null,
      "actor_type": "user",
      "actor_id": "u-03",
      "actor_role": "warehouse_staff",
      "action": "create_goods_receipt",
      "entity": "goods_receipt",
      "entity_id": "1f6e36fe-c327-4ac0-a9ed-037c879af864",
      "meta_json": {
        "po_id": "po-0411",
        "discrepancy": true,
        "approval_id": "b6acd4c4-6981-4b48-a218-33d4c36f54dd"
      },
      "created_at": "2026-12-25T15:13:39+07:00"
    }
  ],
  "meta": {
    "page": 1,
    "limit": 5,
    "total": 18
  }
}
```

---

### 52. List Telegram Logs
**`GET /api/v1/telegram/logs`** · Role: **M, P**

```bash
curl -X GET https://api.jagarak.id/api/v1/telegram/logs \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

**Response (200 OK):**
```json
{
  "data": [
    {
      "id": "c31df8ce-1e45-4a9d-9c8b-2534b83fa102",
      "run_id": "68fbf3eb-b2ce-42b1-8813-3a5e20cfb544",
      "kind": "brief_summary",
      "message": "[JagaRak Brief Ringkasan]\nRun: 68fbf3eb | Status: waiting_approval\nTotal item brief: 4 | Konflik: 4\nDikirim oleh: Maya Anggraini",
      "status": "skipped",
      "attempts": 1,
      "error": "Telegram disabled or token/chat_id not configured",
      "sent_at": null
    },
    {
      "id": "45c42456-02f3-404a-a3f9-6fd7db32a76e",
      "run_id": "68fbf3eb-b2ce-42b1-8813-3a5e20cfb544",
      "kind": "final_report",
      "message": "[JagaRak Laporan Akhir]\nRun ID: 68fbf3eb\nStatus: completed (closed_by_manager)\nRingkasan: Run ditutup manual oleh Sari Kusuma. 2 tugas terbuka diubah ke expired.",
      "status": "skipped",
      "attempts": 1,
      "error": "Telegram disabled or token/chat_id not configured",
      "sent_at": null
    }
  ]
}
```

---

### 53. Resend Telegram
**`POST /api/v1/telegram/logs/{log_id}/resend`** · Role: **M (ops_manager)**

| Nama | Lokasi | Tipe | Wajib |
| :--- | :--- | :--- | :--- |
| `log_id` | path | `string` | Wajib |

```bash
curl -X POST https://api.jagarak.id/api/v1/telegram/logs/e018c05d-e786-470c-bdb8-07b2b67b6ac6/resend \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

**Response (200 OK):**
```json
{
  "id": "e018c05d-e786-470c-bdb8-07b2b67b6ac6",
  "status": "skipped",
  "attempts": 2,
  "error": "TELEGRAM_BOT_TOKEN atau chat_id belum diisi"
}
```

---

### 54. Get Telegram Settings
**`GET /api/v1/telegram/settings`** · Role: **M (ops_manager)**

```bash
curl -X GET https://api.jagarak.id/api/v1/telegram/settings \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

**Response (200 OK):**
```json
{
  "chat_id": "",
  "is_enabled": false,
  "bot_token_configured": false
}
```

---

### 55. Update Telegram Settings
**`PUT /api/v1/telegram/settings`** · Role: **M (ops_manager)**

| Nama | Lokasi | Tipe | Wajib |
| :--- | :--- | :--- | :--- |
| `chat_id` | body (JSON) | `string` | Wajib |
| `is_enabled` | body (JSON) | `boolean` | Wajib |

```bash
curl -X PUT https://api.jagarak.id/api/v1/telegram/settings \
  -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"chat_id": "123456789", "is_enabled": false}'
```

**Response (200 OK):**
```json
{
  "chat_id": "123456789",
  "is_enabled": false
}
```

---

### 56. Test Telegram
**`POST /api/v1/telegram/test`** · Role: **M (ops_manager)**

```bash
curl -X POST https://api.jagarak.id/api/v1/telegram/test \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

**Response (200 OK):**
```json
{
  "id": "e018c05d-e786-470c-bdb8-07b2b67b6ac6",
  "status": "skipped",
  "error": "Telegram disabled or token/chat_id not configured"
}
```

---

### 57. Simulate Scenario
**`POST /api/v1/dev/simulate`** · Role: **M (ops_manager)**

| Nama | Lokasi | Tipe | Wajib |
| :--- | :--- | :--- | :--- |
| `scenario` | body (JSON) | `"demand_spike" | "supplier_delay" | "short_delivery"` | Wajib |

```bash
curl -X POST https://api.jagarak.id/api/v1/dev/simulate \
  -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"scenario": "demand_spike"}'
```

**Response (200 OK):**
```json
{
  "scenario": "demand_spike",
  "affected": [
    {
      "product_id": "p-001",
      "location_id": "loc-B-shelf",
      "new_on_hand": 0
    },
    {
      "product_id": "p-003",
      "location_id": "loc-D-shelf",
      "new_on_hand": 6
    }
  ]
}
```

---

### 58. Reset Seed Data
**`POST /api/v1/dev/simulate/reset`** · Role: **M (ops_manager)**

```bash
curl -X POST https://api.jagarak.id/api/v1/dev/simulate/reset \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

**Response (200 OK):**
```json
{
  "reset": true,
  "seeded": true,
  "users": 5,
  "branches": 4,
  "locations": 9,
  "sectors": 2,
  "categories": 6,
  "products": 40,
  "suppliers": 4,
  "sales_daily_rows": 14400,
  "inventory_rows": 360
}
```

---

### 59. Fast Forward Demo
**`POST /api/v1/dev/fast-forward`** · Role: **M (DEMO_MODE=true)**

```bash
curl -X POST https://api.jagarak.id/api/v1/dev/fast-forward \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

**Response (200 OK):**
```json
{
  "po_shipped": 1,
  "transfers_in_transit": 0
}
```

---

## Health

### 60. Health Check
**`GET /api/v1/health`** · Role: **Publik**

```bash
curl -X GET https://api.jagarak.id/api/v1/health
```

**Response (200 OK):**
```json
{
  "status": "ok",
  "service": "JagaRak Backend",
  "version": "2.0.0"
}
```

---

### 61. Health Check
**`GET /health`** · Role: **Publik**

```bash
curl -X GET https://api.jagarak.id/health
```

**Response (200 OK):**
```json
{
  "status": "ok",
  "service": "JagaRak Backend",
  "version": "2.0.0"
}
```

---
