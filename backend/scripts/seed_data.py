import random
from datetime import timedelta
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from app.models import (
    AuditLog,
    Branch,
    Inventory,
    Location,
    Product,
    PurchaseOrder,
    PurchaseOrderItem,
    PurchaseRequisition,
    PurchaseRequisitionItem,
    SalesDaily,
    StockMovement,
    Supplier,
    SupplierProduct,
    Transfer,
    User,
)
from app.security import hash_password
from app.services.forecast import classify_stock_status, compute_forecast_metrics
from app.utils import now_wib, to_iso_wib

BRANCH_DEFS = [
    ("BR-A", "Cabang A", "Jakarta Selatan", "Jl. Kemang Raya No. 12"),
    ("BR-B", "Cabang B", "Jakarta Barat", "Jl. Tanjung Duren Raya No. 45"),
    ("BR-C", "Cabang C", "Bandung", "Jl. Riau No. 88"),
    ("BR-D", "Cabang D", "Semarang", "Jl. Pandanaran No. 31"),
]

SUPPLIER_DEFS = [
    ("SUP-01", "PT Sumber Pangan", "order@sumberpangan.co.id", "021-5550101", 0.91, 3),
    ("SUP-02", "CV Mitra Kopi", "sales@mitrakopi.id", "021-5550202", 0.85, 2),
    ("SUP-03", "PT Susu Nusantara", "b2b@susunusantara.co.id", "021-5550303", 0.88, 3),
    ("SUP-04", "UD Gula Jaya", "admin@gulajaya.id", "024-7770404", 0.79, 4),
]

# 40 realistic Indonesian FMCG SKUs: (sku, name, category, unit, pack_size, unit_price, base_daily_demand)
PRODUCT_DEFS = [
    ("SKU-001", "Mie Goreng", "Makanan Instan", "pcs", 40, 3200, 9.0),
    ("SKU-002", "Kopi Sachet", "Minuman", "renceng", 10, 14500, 14.0),
    ("SKU-003", "Susu UHT", "Minuman", "kotak", 24, 6500, 11.0),
    ("SKU-004", "Teh Botol", "Minuman", "botol", 24, 4200, 10.0),
    ("SKU-005", "Gula 1 kg", "Bahan Pokok", "pack", 20, 16500, 8.0),
    ("SKU-006", "Sabun Cair", "Perawatan Diri", "pouch", 12, 21000, 6.0),
    ("SKU-007", "Minyak Goreng", "Bahan Pokok", "pouch", 12, 34000, 7.0),
    ("SKU-008", "Beras Premium 5 kg", "Bahan Pokok", "karung", 10, 72000, 5.5),
    ("SKU-009", "Mie Kuah Soto", "Makanan Instan", "pcs", 40, 3100, 8.5),
    ("SKU-010", "Air Mineral 600 ml", "Minuman", "botol", 24, 3000, 18.0),
    ("SKU-011", "Kecap Manis 520 ml", "Bumbu Dapur", "pouch", 12, 18500, 5.0),
    ("SKU-012", "Saus Sambal 335 ml", "Bumbu Dapur", "botol", 12, 14000, 4.5),
    ("SKU-013", "Tepung Terigu 1 kg", "Bahan Pokok", "pack", 20, 12500, 6.0),
    ("SKU-014", "Garam Beryodium 500 g", "Bumbu Dapur", "pack", 24, 4500, 5.0),
    ("SKU-015", "Sarden Kaleng 155 g", "Makanan Kaleng", "kaleng", 24, 11500, 4.0),
    ("SKU-016", "Biskuit Kelapa 300 g", "Snack", "pack", 12, 11000, 6.5),
    ("SKU-017", "Wafer Cokelat 130 g", "Snack", "pack", 20, 8500, 7.5),
    ("SKU-018", "Keripik Kentang 68 g", "Snack", "pack", 12, 10500, 6.0),
    ("SKU-019", "Kental Manis 545 g", "Bahan Pokok", "pouch", 12, 16000, 5.5),
    ("SKU-020", "Teh Celup Isi 25", "Minuman", "box", 24, 7500, 5.0),
    ("SKU-021", "Sirup Cocopandan 460 ml", "Minuman", "botol", 12, 22000, 3.0),
    ("SKU-022", "Deterjen Bubuk 800 g", "Kebersihan", "pack", 12, 19500, 5.0),
    ("SKU-023", "Pewangi Pakaian 900 ml", "Kebersihan", "pouch", 12, 17500, 4.5),
    ("SKU-024", "Sabun Cuci Piring 750 ml", "Kebersihan", "pouch", 12, 14500, 6.5),
    ("SKU-025", "Pembersih Lantai 780 ml", "Kebersihan", "pouch", 12, 15000, 4.0),
    ("SKU-026", "Shampo Sachet", "Perawatan Diri", "renceng", 12, 11000, 8.0),
    ("SKU-027", "Pasta Gigi 190 g", "Perawatan Diri", "tube", 12, 15500, 5.0),
    ("SKU-028", "Sikat Gigi Soft", "Perawatan Diri", "pcs", 24, 7500, 4.0),
    ("SKU-029", "Tisu Wajah 250 Sheet", "Kebersihan", "pack", 20, 12000, 7.0),
    ("SKU-030", "Deodoran Roll On 50 ml", "Perawatan Diri", "botol", 12, 19000, 3.5),
    ("SKU-031", "Minyak Kayu Putih 60 ml", "Kesehatan", "botol", 12, 24000, 3.0),
    ("SKU-032", "Popok Bayi M20", "Perlengkapan Bayi", "pack", 8, 42000, 3.5),
    ("SKU-033", "Tisu Basah Bayi 50s", "Perlengkapan Bayi", "pack", 12, 13500, 4.5),
    ("SKU-034", "Susu Bubuk Anak 400 g", "Minuman", "box", 12, 48000, 3.0),
    ("SKU-035", "Margarin Serbaguna 200 g", "Bahan Pokok", "pack", 24, 7500, 5.5),
    ("SKU-036", "Kopi Hitam Bubuk 165 g", "Minuman", "pack", 20, 15000, 5.0),
    ("SKU-037", "Minuman Isotonik 500 ml", "Minuman", "botol", 24, 7000, 8.0),
    ("SKU-038", "Yogurt Drink 200 ml", "Minuman", "botol", 24, 9000, 6.0),
    ("SKU-039", "Roti Tawar Kupas", "Makanan Segar", "pack", 10, 16000, 6.5),
    ("SKU-040", "Telur Ayam Negeri 10s", "Bahan Pokok", "tray", 10, 28500, 6.0),
]


def seed_database(db: Session) -> dict:
    existing_users = db.execute(select(func.count(User.id))).scalar_one()
    if existing_users > 0:
        return {"seeded": False, "message": "Database already populated"}

    rng = random.Random(42)
    now = now_wib()
    today = now.date()

    # 1. Users
    manager = User(
        name="Manajer Operasional",
        email="manajer@jagarak.id",
        password_hash=hash_password("demo1234"),
        role="ops_manager",
    )
    owner = User(
        name="Pemilik Usaha",
        email="owner@jagarak.id",
        password_hash=hash_password("owner1234"),
        role="owner",
    )
    db.add_all([manager, owner])
    db.flush()

    # 2. Branches & Locations (1 central warehouse + 4 branches x (backroom + shelf))
    warehouse = Location(branch_id=None, code="WH-CENTRAL", name="Gudang Pusat", type="warehouse")
    db.add(warehouse)

    branches: list[Branch] = []
    branch_locs: dict[str, dict[str, Location]] = {}
    for code, name, city, addr in BRANCH_DEFS:
        br = Branch(code=code, name=name, city=city, address=addr)
        db.add(br)
        db.flush()
        branches.append(br)

        backroom = Location(branch_id=br.id, code=f"{code}-BACK", name=f"{name} - Backroom", type="backroom")
        shelf = Location(branch_id=br.id, code=f"{code}-SHELF", name=f"{name} - Rak Utama", type="shelf")
        db.add_all([backroom, shelf])
        db.flush()
        branch_locs[br.id] = {"backroom": backroom, "shelf": shelf}

    # 3. Suppliers
    suppliers: list[Supplier] = []
    for code, name, email, phone, rel, lt in SUPPLIER_DEFS:
        sup = Supplier(
            code=code,
            name=name,
            contact_email=email,
            phone=phone,
            reliability_score=rel,
            default_lead_time_days=lt,
        )
        db.add(sup)
        suppliers.append(sup)
    db.flush()

    # 4. Products + SupplierProducts
    products: list[Product] = []
    product_base_daily: dict[str, float] = {}
    for idx, (sku, name, cat, unit, pack, price, base_daily) in enumerate(PRODUCT_DEFS):
        prod = Product(
            sku=sku,
            name=name,
            category=cat,
            unit=unit,
            pack_size=pack,
            unit_price=price,
            review_days=7,
        )
        db.add(prod)
        db.flush()
        products.append(prod)
        product_base_daily[prod.id] = base_daily

        # Assign 3 suppliers per SKU so supplier scoring always compares real alternatives
        primary_sup_idx = idx % len(suppliers)
        for offset in range(3):
            sup = suppliers[(primary_sup_idx + offset) % len(suppliers)]
            price_mult = 1.0 if offset == 0 else (1.06 if offset == 1 else 1.11)
            lt_offset = 0 if offset == 0 else (1 if offset == 1 else 2)
            sp = SupplierProduct(
                supplier_id=sup.id,
                product_id=prod.id,
                unit_price=int(round((price * price_mult) / 50) * 50),
                lead_time_days=max(1, sup.default_lead_time_days + lt_offset),
                moq=pack * (2 if offset == 0 else 3),
                is_preferred=(offset == 0),
            )
            db.add(sp)
    db.flush()

    # 5. 90 days of deterministic sales_daily across all 4 branches x 40 SKUs
    sales_rows: list[SalesDaily] = []
    recent_sales_map: dict[tuple[str, str], list[tuple[int, bool]]] = {}

    for b_idx, br in enumerate(branches):
        branch_factor = [1.0, 0.92, 0.85, 0.78][b_idx]
        for p_idx, prod in enumerate(products):
            base = product_base_daily[prod.id] * branch_factor
            series_28: list[tuple[int, bool]] = []
            for d_back in range(89, -1, -1):
                s_date = today - timedelta(days=d_back)
                # Weekend bump + noise
                weekend_mult = 1.25 if s_date.weekday() >= 5 else 1.0
                noise = rng.uniform(0.65, 1.38)
                was_stockout = ((d_back + p_idx + b_idx) % 29 == 0) and d_back > 3
                qty = 0 if was_stockout else max(1, int(round(base * weekend_mult * noise)))
                sales_rows.append(
                    SalesDaily(
                        product_id=prod.id,
                        branch_id=br.id,
                        sales_date=s_date,
                        qty_sold=qty,
                        was_stockout=was_stockout,
                    )
                )
                if d_back < 28:
                    series_28.append((qty, was_stockout))
            recent_sales_map[(prod.id, br.id)] = series_28

    db.bulk_save_objects(sales_rows)
    db.flush()

    # 6. Inventory for Gudang Pusat + 4 branches (shelf + backroom)
    # Deliberately create realistic variations (stockout, critical, low, overstock, ok)
    inv_rows: list[Inventory] = []
    for p_idx, prod in enumerate(products):
        # Central warehouse stock: mostly healthy, a few low so procurement is needed
        wh_rop = int(round(product_base_daily[prod.id] * 4 * 3 + 40))
        wh_on_hand = 24 if p_idx in (0, 2, 11) else (wh_rop * 2 + 80 + (p_idx % 5) * 20)
        inv_rows.append(
            Inventory(
                product_id=prod.id,
                location_id=warehouse.id,
                on_hand=wh_on_hand,
                reserved=12 if p_idx % 4 == 0 else 0,
                on_order=0,
                min_stock=max(10, wh_rop // 2),
                max_stock=wh_rop * 4,
                safety_stock=40,
                rop=wh_rop,
                avg_daily=round(product_base_daily[prod.id] * 3.5, 2),
                sigma_daily=4.2,
                status=classify_stock_status(wh_on_hand, wh_rop, wh_rop * 4),
            )
        )

        for b_idx, br in enumerate(branches):
            metrics = compute_forecast_metrics(
                recent_sales_map[(prod.id, br.id)],
                lead_time_days=3,
                review_days=prod.review_days,
            )
            rop = metrics.rop
            target_max = metrics.target_max

            # Make specific cells match JagaRak prototype dramatic scenarios
            if p_idx == 0 and b_idx == 0:
                # Mie Goreng Cabang A: critical! (matches prototype hero scenario)
                shelf_oh, back_oh = 18, 0
            elif p_idx == 4 and b_idx == 0:
                # Gula 1 kg Cabang A: stockout
                shelf_oh, back_oh = 0, 0
            elif p_idx == 1 and b_idx == 3:
                # Kopi Sachet Cabang D: shelf stockout, but backroom has stock (triggers shelf replenishment!)
                shelf_oh, back_oh = 0, 48
            elif p_idx == 2 and b_idx == 1:
                # Susu UHT Cabang B: critical
                shelf_oh, back_oh = 12, 0
            elif p_idx == 6 and b_idx == 2:
                # Minyak Goreng Cabang C: overstock
                shelf_oh, back_oh = int(target_max * 2.4), 80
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

            shelf_loc = branch_locs[br.id]["shelf"]
            back_loc = branch_locs[br.id]["backroom"]

            inv_rows.append(
                Inventory(
                    product_id=prod.id,
                    location_id=shelf_loc.id,
                    on_hand=shelf_oh,
                    reserved=0,
                    on_order=0,
                    min_stock=max(1, rop // 2),
                    max_stock=target_max,
                    safety_stock=metrics.safety_stock,
                    rop=rop,
                    avg_daily=metrics.avg_daily,
                    sigma_daily=metrics.sigma_daily,
                    status=classify_stock_status(shelf_oh, rop, target_max),
                )
            )
            inv_rows.append(
                Inventory(
                    product_id=prod.id,
                    location_id=back_loc.id,
                    on_hand=back_oh,
                    reserved=0,
                    on_order=0,
                    min_stock=max(1, rop // 3),
                    max_stock=target_max,
                    safety_stock=metrics.safety_stock,
                    rop=max(10, rop // 2),
                    avg_daily=metrics.avg_daily,
                    sigma_daily=metrics.sigma_daily,
                    status=classify_stock_status(back_oh, max(10, rop // 2), target_max),
                )
            )

    db.bulk_save_objects(inv_rows)
    db.flush()

    # 7. Sample PR, POs (shipped, confirmed, received), Transfers, Movements, Audit Logs
    pr1 = PurchaseRequisition(
        pr_number="PR-2026-001",
        status="converted",
        reason="Restock stok gudang pusat untuk produk fast-moving",
        created_by="agent_ino",
    )
    db.add(pr1)
    db.flush()
    db.add(
        PurchaseRequisitionItem(
            pr_id=pr1.id,
            product_id=products[1].id,
            location_id=warehouse.id,
            qty_requested=120,
        )
    )

    po_shipped = PurchaseOrder(
        po_number="PO-0412",
        pr_id=pr1.id,
        supplier_id=suppliers[0].id,
        delivery_location_id=warehouse.id,
        status="shipped",
        total_amount=1450000,
        eta=now + timedelta(days=1),
        approved_by=manager.id,
        timeline=[
            {"status": "draft", "at": to_iso_wib(now - timedelta(days=2)), "note": "Disusun oleh Agen Prima"},
            {"status": "approved", "at": to_iso_wib(now - timedelta(days=2) + timedelta(hours=1)), "note": "Disetujui Manajer Operasional"},
            {"status": "sent", "at": to_iso_wib(now - timedelta(days=2) + timedelta(hours=1)), "note": "Dikirim ke PT Sumber Pangan"},
            {"status": "confirmed", "at": to_iso_wib(now - timedelta(days=1)), "note": "Dikonfirmasi supplier"},
            {"status": "shipped", "at": to_iso_wib(now - timedelta(hours=6)), "note": "Dalam pengiriman menuju Gudang Pusat"},
        ],
    )
    db.add(po_shipped)
    db.flush()
    db.add_all([
        PurchaseOrderItem(po_id=po_shipped.id, product_id=products[1].id, qty_ordered=60, qty_received=0, unit_price=14500),
        PurchaseOrderItem(po_id=po_shipped.id, product_id=products[3].id, qty_ordered=138, qty_received=0, unit_price=4200),
    ])

    po_confirmed = PurchaseOrder(
        po_number="PO-0411",
        supplier_id=suppliers[1].id,
        delivery_location_id=warehouse.id,
        status="confirmed",
        total_amount=860000,
        eta=now + timedelta(days=2),
        approved_by=manager.id,
        timeline=[
            {"status": "draft", "at": to_iso_wib(now - timedelta(days=1)), "note": "Disusun oleh Agen Prima"},
            {"status": "sent", "at": to_iso_wib(now - timedelta(days=1)), "note": "Dikirim ke CV Mitra Kopi"},
            {"status": "confirmed", "at": to_iso_wib(now - timedelta(hours=10)), "note": "Dikonfirmasi supplier"},
        ],
    )
    db.add(po_confirmed)
    db.flush()
    db.add(PurchaseOrderItem(po_id=po_confirmed.id, product_id=products[9].id, qty_ordered=200, qty_received=0, unit_price=3000))

    po_received = PurchaseOrder(
        po_number="PO-0405",
        supplier_id=suppliers[3].id,
        delivery_location_id=warehouse.id,
        status="received",
        total_amount=540000,
        approved_by=manager.id,
        timeline=[
            {"status": "sent", "at": to_iso_wib(now - timedelta(days=5)), "note": "Dikirim ke UD Gula Jaya"},
            {"status": "received", "at": to_iso_wib(now - timedelta(days=2)), "note": "Diterima lengkap di Gudang Pusat"},
        ],
    )
    db.add(po_received)
    db.flush()
    db.add(PurchaseOrderItem(po_id=po_received.id, product_id=products[4].id, qty_ordered=32, qty_received=32, unit_price=16500))

    # Update on_order on warehouse inventory for open PO items
    for item in [
        (products[1].id, 60),
        (products[3].id, 138),
        (products[9].id, 200),
    ]:
        wh_inv = db.execute(
            select(Inventory).where(Inventory.product_id == item[0], Inventory.location_id == warehouse.id)
        ).scalar_one_or_none()
        if wh_inv:
            wh_inv.on_order += item[1]

    # Sample Transfers
    tr1 = Transfer(
        transfer_number="TR-210",
        product_id=products[2].id,
        from_location_id=warehouse.id,
        to_location_id=branch_locs[branches[3].id]["shelf"].id,
        qty=60,
        status="in_transit",
        created_by="agent_wiro",
    )
    tr2 = Transfer(
        transfer_number="TR-209",
        product_id=products[0].id,
        from_location_id=warehouse.id,
        to_location_id=branch_locs[branches[1].id]["shelf"].id,
        qty=48,
        status="in_transit",
        created_by="agent_wiro",
    )
    tr3 = Transfer(
        transfer_number="TR-205",
        product_id=products[6].id,
        from_location_id=warehouse.id,
        to_location_id=branch_locs[branches[2].id]["shelf"].id,
        qty=36,
        qty_received=36,
        status="received",
        created_by="agent_wiro",
        received_at=now - timedelta(days=1),
    )
    db.add_all([tr1, tr2, tr3])

    # Sample StockMovements & AuditLogs
    db.add_all([
        StockMovement(
            product_id=products[4].id,
            location_id=warehouse.id,
            movement_type="receipt",
            qty_delta=32,
            balance_after=140,
            reference_type="purchase_order",
            reference_id=po_received.id,
            notes="Penerimaan PO-0405",
            created_by="Manajer Operasional",
            created_at=now - timedelta(days=2),
        ),
        StockMovement(
            product_id=products[0].id,
            location_id=branch_locs[branches[0].id]["shelf"].id,
            movement_type="sale",
            qty_delta=-9,
            balance_after=18,
            reference_type="pos",
            notes="Penjualan harian Cabang A",
            created_by="pos_sync",
            created_at=now - timedelta(hours=4),
        ),
        AuditLog(
            actor="Agen Ino",
            actor_role="agent",
            action="Memindai stok 4 cabang dan menemukan Mie Goreng Cabang A kritis",
            entity_type="inventory",
            entity_id=branch_locs[branches[0].id]["shelf"].id,
            details={"product": "Mie Goreng", "on_hand": 18},
            is_agent=True,
            created_at=now - timedelta(hours=2),
        ),
        AuditLog(
            actor="Supplier Simulator",
            actor_role="supplier",
            action="Mengubah status PO-0412 menjadi shipped",
            entity_type="purchase_order",
            entity_id=po_shipped.id,
            details={"po_number": "PO-0412", "status": "shipped"},
            is_agent=False,
            created_at=now - timedelta(hours=1),
        ),
    ])

    db.commit()
    return {
        "seeded": True,
        "branches": len(branches),
        "locations": 1 + len(branches) * 2,
        "products": len(products),
        "suppliers": len(suppliers),
        "sales_daily_rows": len(sales_rows),
        "inventory_rows": len(inv_rows),
    }
