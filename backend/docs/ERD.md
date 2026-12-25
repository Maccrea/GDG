# JagaRak v2 — Entity Relationship Diagram (ERD)

Introspeksi otomatis dari `app/models/` (**33 tabel**, **53 Foreign Key**: **41 wajib `1:N`**, **12 opsional `0..1:N`**, **7 tabel junction `M:N`**, **0 relasi `1:1` ketat**).

- **Diagram Ringkas (PK & FK saja):** [`JagaRak_ERD_Ringkas.png`](JagaRak_ERD_Ringkas.png)
- **Diagram Detail Lengkap (PNG):** [`JagaRak_ERD.png`](JagaRak_ERD.png)
- **Diagram Vektor (SVG):** [`JagaRak_ERD.svg`](JagaRak_ERD.svg)
- **Format DBML (`dbdiagram.io`):** [`JagaRak_ERD.dbml`](JagaRak_ERD.dbml)

## 1. Daftar 7 Tabel Junction (`M:N`)
| Tabel Junction | Menghubungkan |
| :--- | :--- |
| `supplier_products` | `suppliers <-> products` |
| `inventory` | `products <-> locations` |
| `stock_count_items` | `stock_counts <-> products` |
| `purchase_order_items` | `purchase_orders <-> products` |
| `goods_receipt_items` | `goods_receipts <-> products` |
| `transfer_items` | `transfers <-> products` |
| `snapshot_inventory` | `snapshots <-> products <-> locations` |

## 2. Daftar Lengkap Relasi Foreign Key
| No | Parent (`1` / `0..1`) | Child (`N`) | Kolom FK | Kardinalitas |
| :---: | :--- | :--- | :--- | :---: |
| 1 | `snapshots.id` | `snapshot_inventory` | `snapshot_id` | **`1 : N`** |
| 2 | `products.id` | `snapshot_inventory` | `product_id` | **`1 : N`** |
| 3 | `locations.id` | `snapshot_inventory` | `location_id` | **`1 : N`** |
| 4 | `snapshots.id` | `agent_runs` | `snapshot_id` | **`1 : N`** |
| 5 | `users.id` | `agent_runs` | `started_by` | **`1 : N`** |
| 6 | `agent_runs.id` | `agent_steps` | `run_id` | **`1 : N`** |
| 7 | `agent_runs.id` | `division_reports` | `run_id` | **`1 : N`** |
| 8 | `snapshots.id` | `division_reports` | `snapshot_id` | **`1 : N`** |
| 9 | `agent_runs.id` | `brief_items` | `run_id` | **`1 : N`** |
| 10 | `products.id` | `brief_items` | `product_id` | **`1 : N`** |
| 11 | `branches.id` | `brief_items` | `branch_id` | **`1 : N`** |
| 12 | `categories.id` | `brief_items` | `category_id` | **`1 : N`** |
| 13 | `agent_runs.id` | `pending_actions` | `run_id` | **`0..1 : N`** |
| 14 | `brief_items.id` | `pending_actions` | `brief_item_id` | **`0..1 : N`** |
| 15 | `users.id` | `pending_actions` | `decided_by` | **`0..1 : N`** |
| 16 | `agent_runs.id` | `field_tasks` | `run_id` | **`1 : N`** |
| 17 | `pending_actions.id` | `field_tasks` | `action_id` | **`0..1 : N`** |
| 18 | `branches.id` | `field_tasks` | `branch_id` | **`0..1 : N`** |
| 19 | `users.id` | `field_tasks` | `done_by` | **`0..1 : N`** |
| 20 | `products.id` | `inventory` | `product_id` | **`1 : N`** |
| 21 | `locations.id` | `inventory` | `location_id` | **`1 : N`** |
| 22 | `products.id` | `stock_movements` | `product_id` | **`1 : N`** |
| 23 | `locations.id` | `stock_movements` | `location_id` | **`1 : N`** |
| 24 | `products.id` | `sales_daily` | `product_id` | **`1 : N`** |
| 25 | `branches.id` | `sales_daily` | `branch_id` | **`1 : N`** |
| 26 | `locations.id` | `stock_counts` | `location_id` | **`1 : N`** |
| 27 | `users.id` | `stock_counts` | `counted_by` | **`1 : N`** |
| 28 | `stock_counts.id` | `stock_count_items` | `count_id` | **`1 : N`** |
| 29 | `products.id` | `stock_count_items` | `product_id` | **`1 : N`** |
| 30 | `branches.id` | `users` | `branch_id` | **`0..1 : N`** |
| 31 | `branches.id` | `locations` | `branch_id` | **`0..1 : N`** |
| 32 | `sectors.id` | `categories` | `sector_id` | **`1 : N`** |
| 33 | `categories.id` | `products` | `category_id` | **`1 : N`** |
| 34 | `suppliers.id` | `supplier_products` | `supplier_id` | **`1 : N`** |
| 35 | `products.id` | `supplier_products` | `product_id` | **`1 : N`** |
| 36 | `agent_runs.id` | `audit_logs` | `run_id` | **`0..1 : N`** |
| 37 | `users.id` | `notifications` | `user_id` | **`1 : N`** |
| 38 | `users.id` | `telegram_settings` | `updated_by` | **`0..1 : N`** |
| 39 | `agent_runs.id` | `telegram_logs` | `run_id` | **`0..1 : N`** |
| 40 | `purchase_requisitions.id` | `purchase_orders` | `pr_id` | **`0..1 : N`** |
| 41 | `suppliers.id` | `purchase_orders` | `supplier_id` | **`1 : N`** |
| 42 | `locations.id` | `purchase_orders` | `delivery_location_id` | **`1 : N`** |
| 43 | `purchase_orders.id` | `purchase_order_items` | `po_id` | **`1 : N`** |
| 44 | `products.id` | `purchase_order_items` | `product_id` | **`1 : N`** |
| 45 | `purchase_orders.id` | `purchase_order_events` | `po_id` | **`1 : N`** |
| 46 | `purchase_orders.id` | `goods_receipts` | `po_id` | **`1 : N`** |
| 47 | `users.id` | `goods_receipts` | `received_by` | **`1 : N`** |
| 48 | `goods_receipts.id` | `goods_receipt_items` | `receipt_id` | **`1 : N`** |
| 49 | `products.id` | `goods_receipt_items` | `product_id` | **`1 : N`** |
| 50 | `locations.id` | `transfers` | `from_location_id` | **`1 : N`** |
| 51 | `locations.id` | `transfers` | `to_location_id` | **`1 : N`** |
| 52 | `transfers.id` | `transfer_items` | `transfer_id` | **`1 : N`** |
| 53 | `products.id` | `transfer_items` | `product_id` | **`1 : N`** |

## 3. Mermaid `erDiagram`
```mermaid
erDiagram
    snapshots ||--o{ snapshot_inventory : "snapshot_id (1 : N)"
    products ||--o{ snapshot_inventory : "product_id (1 : N)"
    locations ||--o{ snapshot_inventory : "location_id (1 : N)"
    snapshots ||--o{ agent_runs : "snapshot_id (1 : N)"
    users ||--o{ agent_runs : "started_by (1 : N)"
    agent_runs ||--o{ agent_steps : "run_id (1 : N)"
    agent_runs ||--o{ division_reports : "run_id (1 : N)"
    snapshots ||--o{ division_reports : "snapshot_id (1 : N)"
    agent_runs ||--o{ brief_items : "run_id (1 : N)"
    products ||--o{ brief_items : "product_id (1 : N)"
    branches ||--o{ brief_items : "branch_id (1 : N)"
    categories ||--o{ brief_items : "category_id (1 : N)"
    agent_runs |o--o{ pending_actions : "run_id (0..1 : N)"
    brief_items |o--o{ pending_actions : "brief_item_id (0..1 : N)"
    users |o--o{ pending_actions : "decided_by (0..1 : N)"
    agent_runs ||--o{ field_tasks : "run_id (1 : N)"
    pending_actions |o--o{ field_tasks : "action_id (0..1 : N)"
    branches |o--o{ field_tasks : "branch_id (0..1 : N)"
    users |o--o{ field_tasks : "done_by (0..1 : N)"
    products ||--o{ inventory : "product_id (1 : N)"
    locations ||--o{ inventory : "location_id (1 : N)"
    products ||--o{ stock_movements : "product_id (1 : N)"
    locations ||--o{ stock_movements : "location_id (1 : N)"
    products ||--o{ sales_daily : "product_id (1 : N)"
    branches ||--o{ sales_daily : "branch_id (1 : N)"
    locations ||--o{ stock_counts : "location_id (1 : N)"
    users ||--o{ stock_counts : "counted_by (1 : N)"
    stock_counts ||--o{ stock_count_items : "count_id (1 : N)"
    products ||--o{ stock_count_items : "product_id (1 : N)"
    branches |o--o{ users : "branch_id (0..1 : N)"
    branches |o--o{ locations : "branch_id (0..1 : N)"
    sectors ||--o{ categories : "sector_id (1 : N)"
    categories ||--o{ products : "category_id (1 : N)"
    suppliers ||--o{ supplier_products : "supplier_id (1 : N)"
    products ||--o{ supplier_products : "product_id (1 : N)"
    agent_runs |o--o{ audit_logs : "run_id (0..1 : N)"
    users ||--o{ notifications : "user_id (1 : N)"
    users |o--o{ telegram_settings : "updated_by (0..1 : N)"
    agent_runs |o--o{ telegram_logs : "run_id (0..1 : N)"
    purchase_requisitions |o--o{ purchase_orders : "pr_id (0..1 : N)"
    suppliers ||--o{ purchase_orders : "supplier_id (1 : N)"
    locations ||--o{ purchase_orders : "delivery_location_id (1 : N)"
    purchase_orders ||--o{ purchase_order_items : "po_id (1 : N)"
    products ||--o{ purchase_order_items : "product_id (1 : N)"
    purchase_orders ||--o{ purchase_order_events : "po_id (1 : N)"
    purchase_orders ||--o{ goods_receipts : "po_id (1 : N)"
    users ||--o{ goods_receipts : "received_by (1 : N)"
    goods_receipts ||--o{ goods_receipt_items : "receipt_id (1 : N)"
    products ||--o{ goods_receipt_items : "product_id (1 : N)"
    locations ||--o{ transfers : "from_location_id (1 : N)"
    locations ||--o{ transfers : "to_location_id (1 : N)"
    transfers ||--o{ transfer_items : "transfer_id (1 : N)"
    products ||--o{ transfer_items : "product_id (1 : N)"
```
