import random
from datetime import timedelta
from decimal import Decimal
from sqlalchemy import func, insert, select
from sqlalchemy.orm import Session
from app.models import (
    AuditLog,
    Branch,
    Category,
    Inventory,
    Location,
    Notification,
    Product,
    PurchaseOrder,
    PurchaseOrderEvent,
    PurchaseOrderItem,
    PurchaseRequisition,
    SalesDaily,
    Sector,
    StockMovement,
    Supplier,
    SupplierProduct,
    TelegramSetting,
    Transfer,
    TransferItem,
    User,
)
from app.security import hash_password
from app.services.forecast import classify_stock_status, compute_forecast_metrics
from app.utils import now_utc

BRANCH_DEFS = [
    ("b-A", "BR-A", "Cabang A"),
    ("b-B", "BR-B", "Cabang B"),
    ("b-C", "BR-C", "Cabang C"),
    ("b-D", "BR-D", "Cabang D"),
]

USER_DEFS = [
    ("u-01", "Sari Kusuma", "manajer@jagarak.id", "ops_manager", None),
    ("u-02", "Rina Wulandari", "inventory@jagarak.id", "inventory_staff", None),
    ("u-03", "Dedi Pratama", "gudang@jagarak.id", "warehouse_staff", None),
    ("u-04", "Maya Anggraini", "procurement@jagarak.id", "procurement_staff", None),
    ("u-05", "Agus Setiawan", "toko@jagarak.id", "store_staff", "b-A"),
]

SECTOR_DEFS = [
    ("sec-fmcg", "Food & Beverage"),
    ("sec-home", "Home & Personal Care"),
]

# (id, sector_id, name, stock_method, service_level, lead_time_days, pack_size, moq, po_threshold)
CATEGORY_DEFS = [
    ("cat-instant", "sec-fmcg", "Makanan Instan", "rop_safety", 95, 3, 40, 80, 5000000),
    ("cat-beverage", "sec-fmcg", "Minuman", "rop_safety", 95, 2, 24, 48, 5000000),
    ("cat-staple", "sec-fmcg", "Bahan Pokok", "rop_safety", 95, 3, 12, 24, 5000000),
    ("cat-snack", "sec-fmcg", "Snack & Bumbu", "min_max", 90, 3, 12, 24, 5000000),
    ("cat-clean", "sec-home", "Kebersihan", "min_max", 90, 4, 12, 24, 5000000),
    ("cat-personal", "sec-home", "Perawatan Diri", "min_max", 90, 4, 12, 24, 5000000),
]

SUPPLIER_DEFS = [
    ("sup-01", "PT Sumber Pangan", Decimal("0.91"), 3),
    ("sup-02", "CV Mitra Kopi", Decimal("0.85"), 2),
    ("sup-03", "PT Susu Nusantara", Decimal("0.88"), 3),
    ("sup-04", "UD Gula Jaya", Decimal("0.79"), 4),
]

# 40 realistic Indonesian FMCG SKUs:
# (id, sku, name, category_id, unit, cost_price, sell_price, base_daily_demand)
PRODUCT_DEFS = [
    ("p-001", "SKU-001", "Mie Goreng", "cat-instant", "pcs", 2800, 3500, 9.0),
    ("p-002", "SKU-002", "Kopi Sachet", "cat-beverage", "renceng", 12500, 15000, 14.0),
    ("p-003", "SKU-003", "Susu UHT", "cat-beverage", "kotak", 5500, 7000, 11.0),
    ("p-004", "SKU-004", "Teh Botol", "cat-beverage", "botol", 3500, 4500, 10.0),
    ("p-005", "SKU-005", "Gula 1 kg", "cat-staple", "pack", 14500, 17000, 8.0),
    ("p-006", "SKU-006", "Sabun Cair", "cat-personal", "pouch", 18000, 22000, 6.0),
    ("p-007", "SKU-007", "Minyak Goreng", "cat-staple", "pouch", 30000, 35000, 7.0),
    ("p-008", "SKU-008", "Beras Premium 5 kg", "cat-staple", "karung", 64000, 73000, 5.5),
    ("p-009", "SKU-009", "Mie Kuah Soto", "cat-instant", "pcs", 2700, 3400, 8.5),
    ("p-010", "SKU-010", "Air Mineral 600 ml", "cat-beverage", "botol", 2200, 3500, 18.0),
    ("p-011", "SKU-011", "Kecap Manis 520 ml", "cat-snack", "pouch", 15500, 19000, 5.0),
    ("p-012", "SKU-012", "Saus Sambal 335 ml", "cat-snack", "botol", 11800, 14500, 4.5),
    ("p-013", "SKU-013", "Tepung Terigu 1 kg", "cat-staple", "pack", 10500, 13000, 6.0),
    ("p-014", "SKU-014", "Garam Beryodium 500 g", "cat-snack", "pack", 3600, 4800, 5.0),
    ("p-015", "SKU-015", "Sarden Kaleng 155 g", "cat-instant", "kaleng", 9800, 12000, 4.0),
    ("p-016", "SKU-016", "Biskuit Kelapa 300 g", "cat-snack", "pack", 9200, 11500, 6.5),
    ("p-017", "SKU-017", "Wafer Cokelat 130 g", "cat-snack", "pack", 7000, 9000, 7.5),
    ("p-018", "SKU-018", "Keripik Kentang 68 g", "cat-snack", "pack", 8800, 11000, 6.0),
    ("p-019", "SKU-019", "Kental Manis 545 g", "cat-staple", "pouch", 13800, 16500, 5.5),
    ("p-020", "SKU-020", "Teh Celup Isi 25", "cat-beverage", "box", 6200, 7800, 5.0),
    ("p-021", "SKU-021", "Sirup Cocopandan 460 ml", "cat-beverage", "botol", 18500, 22500, 3.0),
    ("p-022", "SKU-022", "Deterjen Bubuk 800 g", "cat-clean", "pack", 16500, 20000, 5.0),
    ("p-023", "SKU-023", "Pewangi Pakaian 900 ml", "cat-clean", "pouch", 14800, 18000, 4.5),
    ("p-024", "SKU-024", "Sabun Cuci Piring 750 ml", "cat-clean", "pouch", 12200, 15000, 6.5),
    ("p-025", "SKU-025", "Pembersih Lantai 780 ml", "cat-clean", "pouch", 12500, 15500, 4.0),
    ("p-026", "SKU-026", "Shampo Sachet", "cat-personal", "renceng", 9200, 11500, 8.0),
    ("p-027", "SKU-027", "Pasta Gigi 190 g", "cat-personal", "tube", 13000, 16000, 5.0),
    ("p-028", "SKU-028", "Sikat Gigi Soft", "cat-personal", "pcs", 6000, 8000, 4.0),
    ("p-029", "SKU-029", "Tisu Wajah 250 Sheet", "cat-clean", "pack", 10000, 12500, 7.0),
    ("p-030", "SKU-030", "Deodoran Roll On 50 ml", "cat-personal", "botol", 16000, 19500, 3.5),
    ("p-031", "SKU-031", "Minyak Kayu Putih 60 ml", "cat-personal", "botol", 20500, 25000, 3.0),
    ("p-032", "SKU-032", "Popok Bayi M20", "cat-personal", "pack", 36000, 43000, 3.5),
    ("p-033", "SKU-033", "Tisu Basah Bayi 50s", "cat-personal", "pack", 11200, 14000, 4.5),
    ("p-034", "SKU-034", "Susu Bubuk Anak 400 g", "cat-beverage", "box", 41500, 49000, 3.0),
    ("p-035", "SKU-035", "Margarin Serbaguna 200 g", "cat-staple", "pack", 6200, 7800, 5.5),
    ("p-036", "SKU-036", "Kopi Hitam Bubuk 165 g", "cat-beverage", "pack", 12800, 15500, 5.0),
    ("p-037", "SKU-037", "Minuman Isotonik 500 ml", "cat-beverage", "botol", 5600, 7500, 8.0),
    ("p-038", "SKU-038", "Yogurt Drink 200 ml", "cat-beverage", "botol", 7400, 9500, 6.0),
    ("p-039", "SKU-039", "Roti Tawar Kupas", "cat-instant", "pack", 13500, 16500, 6.5),
    ("p-040", "SKU-040", "Telur Ayam Negeri 10s", "cat-staple", "tray", 24500, 29000, 6.0),
]


# 3 demo in_transit transfers destined for Cabang A (loc-wh -> loc-A-shelf)
BRANCH_A_DEMO_TRANSFERS = [
    ("tr-301", 6, [("p-001", 40)]),
    ("tr-302", 4, [("p-005", 24)]),
    ("tr-303", 2, [("p-003", 36), ("p-004", 24)]),
]


def ensure_branch_a_demo_transfers(db: Session, commit: bool = True) -> int:
    """Idempotently ensure the 3 Cabang A in_transit demo transfers exist."""
    if not db.get(Location, "loc-wh") or not db.get(Location, "loc-A-shelf"):
        return 0
    now = now_utc()
    added = 0
    for tr_id, hours_ago, items in BRANCH_A_DEMO_TRANSFERS:
        if db.get(Transfer, tr_id) is not None:
            continue
        db.add(
            Transfer(
                id=tr_id,
                from_location_id="loc-wh",
                to_location_id="loc-A-shelf",
                status="in_transit",
                created_at=now - timedelta(hours=hours_ago),
            )
        )
        db.flush()
        for pid, qty in items:
            db.add(TransferItem(transfer_id=tr_id, product_id=pid, qty=qty, qty_received=0))
        added += 1
    if added > 0 and commit:
        db.commit()
    return added


def seed_database(db: Session) -> dict:
    existing_users = db.execute(select(func.count(User.id))).scalar_one()
    if existing_users > 0:
        added = ensure_branch_a_demo_transfers(db, commit=True)
        return {"seeded": False, "demo_transfers_added": added, "message": "Database already populated"}

    rng = random.Random(42)
    now = now_utc()
    today = now.date()

    # 1. Branches & Locations (1 central warehouse + 4 branches x backroom/shelf)
    branches: list[Branch] = []
    branch_locs: dict[str, dict[str, Location]] = {}
    warehouse = Location(id="loc-wh", branch_id=None, type="warehouse", name="Gudang Pusat")
    db.add(warehouse)

    for b_id, code, name in BRANCH_DEFS:
        br = Branch(id=b_id, code=code, name=name)
        db.add(br)
        branches.append(br)
        suffix = b_id.split("-")[1]
        back = Location(id=f"loc-{suffix}-back", branch_id=b_id, type="backroom", name=f"{name} - Backroom")
        shelf = Location(id=f"loc-{suffix}-shelf", branch_id=b_id, type="shelf", name=f"{name} - Rak Utama")
        db.add_all([back, shelf])
        branch_locs[b_id] = {"backroom": back, "shelf": shelf}
    db.flush()

    # 2. 5 Demo Users (password: demo1234 for all, bcrypt hashed)
    pw_hash = hash_password("demo1234")
    users: list[User] = []
    for u_id, name, email, role, b_id in USER_DEFS:
        u = User(id=u_id, name=name, email=email, password_hash=pw_hash, role=role, branch_id=b_id, is_active=True)
        db.add(u)
        users.append(u)
    db.flush()

    # 3. Sectors & Categories
    for s_id, s_name in SECTOR_DEFS:
        db.add(Sector(id=s_id, name=s_name))
    db.flush()

    cat_map: dict[str, Category] = {}
    for c_id, s_id, c_name, method, sl, lt, pack, moq, threshold in CATEGORY_DEFS:
        cat = Category(
            id=c_id,
            sector_id=s_id,
            name=c_name,
            stock_method=method,
            service_level=sl,
            default_lead_time_days=lt,
            pack_size=pack,
            moq=moq,
            po_threshold=threshold,
        )
        db.add(cat)
        cat_map[c_id] = cat
    db.flush()

    # 4. Suppliers
    suppliers: list[Supplier] = []
    for sup_id, sup_name, rel, _lt in SUPPLIER_DEFS:
        sup = Supplier(id=sup_id, name=sup_name, reliability_score=rel)
        db.add(sup)
        suppliers.append(sup)
    db.flush()

    # 5. Products (40 SKUs) & SupplierProducts (3 options per SKU)
    products: list[Product] = []
    prod_base_daily: dict[str, float] = {}
    for idx, (p_id, sku, name, cat_id, unit, cost, sell, base_daily) in enumerate(PRODUCT_DEFS):
        prod = Product(
            id=p_id,
            sku=sku,
            name=name,
            category_id=cat_id,
            unit=unit,
            cost_price=cost,
            sell_price=sell,
        )
        db.add(prod)
        products.append(prod)
        prod_base_daily[p_id] = base_daily

        cat = cat_map[cat_id]
        primary_idx = idx % len(suppliers)
        for offset in range(3):
            sup = suppliers[(primary_idx + offset) % len(suppliers)]
            price_mult = 1.0 if offset == 0 else (1.06 if offset == 1 else 1.11)
            unit_price = int(round((cost * price_mult) / 50) * 50)
            rel_val = max(Decimal("0.65"), sup.reliability_score - Decimal("0.04") * offset)
            db.add(
                SupplierProduct(
                    supplier_id=sup.id,
                    product_id=p_id,
                    unit_price=unit_price,
                    lead_time_days=max(1, cat.default_lead_time_days + offset),
                    moq=cat.moq * (1 if offset == 0 else 2),
                    reliability=rel_val,
                )
            )
    db.flush()

    # 6. 90 days of deterministic sales_daily across 4 branches x 40 SKUs
    sales_rows: list[dict] = []
    recent_28: dict[tuple[str, str], list[tuple[int, bool]]] = {}
    for b_idx, br in enumerate(branches):
        branch_factor = [1.0, 0.92, 0.85, 0.78][b_idx]
        for prod in products:
            base = prod_base_daily[prod.id] * branch_factor
            series: list[tuple[int, bool]] = []
            for d_back in range(89, -1, -1):
                s_date = today - timedelta(days=d_back)
                weekend = 1.25 if s_date.weekday() >= 5 else 1.0
                noise = rng.uniform(0.65, 1.38)
                qty = max(1, int(round(base * weekend * noise)))
                sales_rows.append({"product_id": prod.id, "branch_id": br.id, "date": s_date, "qty": qty})
                if d_back < 28:
                    series.append((qty, False))
            recent_28[(prod.id, br.id)] = series
    for i in range(0, len(sales_rows), 1500):
        db.execute(insert(SalesDaily), sales_rows[i : i + 1500])
    db.flush()

    # 7. Inventory across warehouse + 4 branches (shelf + backroom)
    inv_rows: list[Inventory] = []
    for p_idx, prod in enumerate(products):
        cat = cat_map[prod.category_id]
        wh_rop = int(round(prod_base_daily[prod.id] * 4 * cat.default_lead_time_days + 40))
        wh_on_hand = 24 if p_idx in (0, 2, 11) else (wh_rop * 2 + 80 + (p_idx % 5) * 20)
        inv_rows.append(
            Inventory(
                product_id=prod.id,
                location_id=warehouse.id,
                on_hand=wh_on_hand,
                on_order=0,
                min_level=max(10, wh_rop // 2),
                max_level=wh_rop * 4,
                safety_stock=40,
                rop=wh_rop,
                status=classify_stock_status(wh_on_hand, wh_rop, wh_rop * 4),
            )
        )

        for b_idx, br in enumerate(branches):
            metrics = compute_forecast_metrics(
                recent_28[(prod.id, br.id)],
                lead_time_days=cat.default_lead_time_days,
                review_days=7,
            )
            rop = metrics.rop
            target_max = metrics.target_max

            if p_idx == 0 and b_idx == 0:
                shelf_oh, back_oh = 18, 0   # Mie Goreng Cabang A critical!
            elif p_idx == 4 and b_idx == 0:
                shelf_oh, back_oh = 0, 0    # Gula 1 kg Cabang A stockout!
            elif p_idx == 1 and b_idx == 3:
                shelf_oh, back_oh = 0, 48   # Kopi Sachet Cabang D shelf empty, backroom ready!
            elif p_idx == 2 and b_idx == 1:
                shelf_oh, back_oh = 12, 0   # Susu UHT Cabang B critical!
            elif p_idx == 6 and b_idx == 2:
                shelf_oh, back_oh = int(target_max * 2.4), 80  # Minyak Goreng Cabang C overstock!
            else:
                mode = (p_idx * 5 + b_idx * 3) % 10
                if mode == 0:
                    shelf_oh, back_oh = 0, 0
                elif mode == 1:
                    shelf_oh, back_oh = max(2, rop // 3), 0
                elif mode in (2, 3):
                    shelf_oh, back_oh = max(5, int(rop * 0.72)), 10
                elif mode == 9:
                    shelf_oh, back_oh = int(rop * 3.8), 40
                else:
                    shelf_oh, back_oh = int(rop * 1.6), 24

            inv_rows.append(
                Inventory(
                    product_id=prod.id,
                    location_id=branch_locs[br.id]["shelf"].id,
                    on_hand=shelf_oh,
                    on_order=0,
                    min_level=max(1, rop // 2),
                    max_level=target_max,
                    safety_stock=metrics.safety_stock,
                    rop=rop,
                    status=classify_stock_status(shelf_oh, rop, target_max),
                )
            )
            inv_rows.append(
                Inventory(
                    product_id=prod.id,
                    location_id=branch_locs[br.id]["backroom"].id,
                    on_hand=back_oh,
                    on_order=0,
                    min_level=max(1, rop // 3),
                    max_level=target_max,
                    safety_stock=metrics.safety_stock,
                    rop=max(10, rop // 2),
                    status=classify_stock_status(back_oh, max(10, rop // 2), target_max),
                )
            )
    db.bulk_save_objects(inv_rows)
    db.flush()

    # 8. Sample PR, POs + PO Events, Transfers + Transfer Items, Movements
    pr1 = PurchaseRequisition(
        id="pr-001",
        status="converted",
        reason="Restock stok gudang pusat untuk produk fast-moving",
        created_at=now - timedelta(days=2),
    )
    db.add(pr1)
    db.flush()

    po1 = PurchaseOrder(
        id="po-0412",
        pr_id=pr1.id,
        supplier_id="sup-01",
        delivery_location_id=warehouse.id,
        status="shipped",
        total=1450000,
        eta=now + timedelta(days=1),
        sent_at=now - timedelta(days=2),
    )
    po2 = PurchaseOrder(
        id="po-0411",
        supplier_id="sup-02",
        delivery_location_id=warehouse.id,
        status="confirmed",
        total=860000,
        eta=now + timedelta(days=2),
        sent_at=now - timedelta(days=1),
    )
    db.add_all([po1, po2])
    db.flush()

    db.add_all([
        PurchaseOrderItem(po_id=po1.id, product_id="p-002", qty=60, unit_price=12500),
        PurchaseOrderItem(po_id=po1.id, product_id="p-004", qty=200, unit_price=3500),
        PurchaseOrderItem(po_id=po2.id, product_id="p-010", qty=390, unit_price=2200),
        PurchaseOrderEvent(po_id=po1.id, status="sent", actor_type="user", note="Dikirim ke PT Sumber Pangan", created_at=now - timedelta(days=2)),
        PurchaseOrderEvent(po_id=po1.id, status="confirmed", actor_type="supplier", note="Dikonfirmasi supplier", created_at=now - timedelta(days=1)),
        PurchaseOrderEvent(po_id=po1.id, status="shipped", actor_type="supplier", note="Dalam pengiriman ke Gudang Pusat", created_at=now - timedelta(hours=6)),
        PurchaseOrderEvent(po_id=po2.id, status="sent", actor_type="user", note="Dikirim ke CV Mitra Kopi", created_at=now - timedelta(days=1)),
        PurchaseOrderEvent(po_id=po2.id, status="confirmed", actor_type="supplier", note="Dikonfirmasi supplier", created_at=now - timedelta(hours=8)),
    ])

    tr1 = Transfer(id="tr-210", from_location_id=warehouse.id, to_location_id="loc-D-shelf", status="in_transit", created_at=now - timedelta(hours=10))
    tr2 = Transfer(id="tr-209", from_location_id=warehouse.id, to_location_id="loc-B-shelf", status="approved", created_at=now - timedelta(hours=4))
    db.add_all([tr1, tr2])
    db.flush()
    db.add_all([
        TransferItem(transfer_id=tr1.id, product_id="p-003", qty=60, qty_received=0),
        TransferItem(transfer_id=tr2.id, product_id="p-001", qty=48, qty_received=0),
    ])
    ensure_branch_a_demo_transfers(db, commit=False)

    # Update on_order on warehouse inventory for open PO items
    for pid, qty in [("p-002", 60), ("p-004", 200), ("p-010", 390)]:
        wh_inv = db.execute(select(Inventory).where(Inventory.product_id == pid, Inventory.location_id == warehouse.id)).scalar_one_or_none()
        if wh_inv:
            wh_inv.on_order += qty

    db.add_all([
        StockMovement(
            product_id="p-001",
            location_id="loc-A-shelf",
            type="sale",
            qty=-9,
            ref_type="pos",
            actor_type="system",
            created_at=now - timedelta(hours=4),
        ),
        Notification(
            user_id="u-01",
            message="Stok Mie Goreng Cabang A kritis (18 unit). Jalankan analisis multi-agen.",
            created_at=now - timedelta(hours=2),
        ),
        Notification(
            user_id="u-05",
            message="Perhatian Cabang A: Gula 1 kg habis di rak utama.",
            created_at=now - timedelta(hours=1),
        ),
        TelegramSetting(id="tg-default", chat_id="", is_enabled=False, updated_by="u-01"),
        AuditLog(
            actor_type="agent",
            actor_id="ino",
            actor_role="inventory",
            action="scan_initial_seed",
            entity="inventory",
            entity_id="loc-A-shelf",
            meta_json={"product": "Mie Goreng", "on_hand": 18},
            created_at=now - timedelta(hours=2),
        ),
    ])

    db.commit()
    return {
        "seeded": True,
        "users": len(users),
        "branches": len(branches),
        "locations": 1 + len(branches) * 2,
        "sectors": len(SECTOR_DEFS),
        "categories": len(CATEGORY_DEFS),
        "products": len(products),
        "suppliers": len(suppliers),
        "sales_daily_rows": len(sales_rows),
        "inventory_rows": len(inv_rows),
    }
