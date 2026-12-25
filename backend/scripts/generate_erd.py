"""
Generate Hub-Centric 3-Column ERD artifacts for JagaRak v2 (33 tables):
- docs/ERD.md
- docs/JagaRak_ERD.dbml
- docs/JagaRak_ERD.svg
- docs/JagaRak_ERD.png
- docs/JagaRak_ERD_Ringkas.png
"""

from html import escape
from pathlib import Path
import sys
from typing import Any

from PIL import Image, ImageDraw, ImageFont
from sqlalchemy import UniqueConstraint

BACKEND_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_ROOT))

from app.database import Base  # noqa: E402
import app.models  # noqa: E402, F401 - register all 33 models

DOCS_DIR = BACKEND_ROOT / "docs"

# 3-Column Hub-Centric Layout (Center = Master Data Hub -> 0 cross-column jumps!)
COLUMNS: list[list[dict[str, Any]]] = [
    [
        {"key": "agent_ai_decisions", "title": "AGENT AI & KEPUTUSAN", "color": "#6D28D9", "bg": "#F5F3FF", "border": "#C4B5FD", "tables": [
            "snapshots", "snapshot_inventory", "agent_runs", "agent_steps",
            "division_reports", "brief_items", "pending_actions", "field_tasks",
        ]},
        {"key": "audit_notif_telegram", "title": "AUDIT, NOTIF & TELEGRAM", "color": "#0F766E", "bg": "#F0FDFA", "border": "#99F6E4", "tables": [
            "audit_logs", "notifications", "telegram_settings", "telegram_logs",
        ]},
    ],
    [
        {"key": "master_data_hub", "title": "MASTER DATA (HUB)", "color": "#1A73E8", "bg": "#EFF6FF", "border": "#93C5FD", "tables": [
            "sectors", "categories", "branches", "locations",
            "products", "suppliers", "supplier_products", "users",
        ]},
    ],
    [
        {"key": "inventory_stock_count", "title": "INVENTORY & STOCK COUNT", "color": "#15803D", "bg": "#F0FDF4", "border": "#86EFAC", "tables": [
            "inventory", "stock_movements", "sales_daily", "stock_counts", "stock_count_items",
        ]},
        {"key": "procurement_transfers", "title": "PROCUREMENT & TRANSFERS", "color": "#C2410C", "bg": "#FFF7ED", "border": "#FDBA74", "tables": [
            "purchase_requisitions", "purchase_orders", "purchase_order_items", "purchase_order_events",
            "goods_receipts", "goods_receipt_items", "transfers", "transfer_items",
        ]},
    ],
]

PARENT_COLORS: dict[str, str] = {
    "users": "#2563EB",
    "branches": "#0284C7",
    "locations": "#0D9488",
    "sectors": "#4F46E5",
    "categories": "#4338CA",
    "products": "#16A34A",
    "suppliers": "#D97706",
    "stock_counts": "#15803D",
    "purchase_requisitions": "#EA580C",
    "purchase_orders": "#DC2626",
    "goods_receipts": "#BE185D",
    "transfers": "#9A3412",
    "snapshots": "#7E22CE",
    "agent_runs": "#6D28D9",
    "brief_items": "#9333EA",
    "pending_actions": "#A21CAF",
}

JUNCTION_TABLES: dict[str, str] = {
    "supplier_products": "suppliers <-> products",
    "inventory": "products <-> locations",
    "stock_count_items": "stock_counts <-> products",
    "purchase_order_items": "purchase_orders <-> products",
    "goods_receipt_items": "goods_receipts <-> products",
    "transfer_items": "transfers <-> products",
    "snapshot_inventory": "snapshots <-> products <-> locations",
}


def short_sql_type(col) -> str:
    raw = str(col.type).upper()
    if raw.startswith("VARCHAR") or raw.startswith("CHAR") or raw.startswith("NUMERIC"):
        return raw.lower()
    if "DATETIME" in raw:
        return "datetime"
    return {"INTEGER": "int", "BIGINTEGER": "bigint", "BIGINT": "bigint", "FLOAT": "float", "BOOLEAN": "bool", "TEXT": "text", "DATE": "date", "JSON": "json"}.get(raw, raw.lower())


def collect_schema() -> tuple[dict[str, dict[str, Any]], list[dict[str, Any]]]:
    tables_info: dict[str, dict[str, Any]] = {}
    fks: list[dict[str, Any]] = []
    for name, table in Base.metadata.tables.items():
        ucols = {c.name for c in table.columns if c.unique}
        for cons in table.constraints:
            if isinstance(cons, UniqueConstraint):
                ucols.update(c.name for c in cons.columns)
        cols = []
        for col in table.columns:
            tgts = [f"{fk.column.table.name}.{fk.column.name}" for fk in col.foreign_keys]
            cols.append({
                "name": col.name,
                "type": short_sql_type(col),
                "m_type": short_sql_type(col).replace("(", "_").replace(")", "").replace(",", "_"),
                "pk": bool(col.primary_key),
                "fk": bool(tgts),
                "uk": col.name in ucols and not col.primary_key,
                "nullable": bool(col.nullable),
                "fk_targets": tgts,
            })
            for fk in col.foreign_keys:
                is_opt = bool(col.nullable)
                fks.append({
                    "from_table": name,
                    "from_col": col.name,
                    "to_table": fk.column.table.name,
                    "to_col": fk.column.name,
                    "nullable": is_opt,
                    "cardinality": "0..1 : N" if is_opt else "1 : N",
                    "mermaid_rel": "|o--o{" if is_opt else "||--o{",
                    "color": PARENT_COLORS.get(fk.column.table.name, "#475569"),
                })
        tables_info[name] = {"name": name, "columns": cols}
    return tables_info, fks


def generate_md(tables_info: dict[str, dict[str, Any]], fks: list[dict[str, Any]]) -> str:
    opt_c = sum(1 for f in fks if f["nullable"])
    req_c = len(fks) - opt_c
    lines = [
        "# JagaRak v2 — Entity Relationship Diagram (ERD)",
        "",
        f"Introspeksi otomatis dari `app/models/` (**{len(tables_info)} tabel**, **{len(fks)} Foreign Key**: **{req_c} wajib `1:N`**, **{opt_c} opsional `0..1:N`**, **{len(JUNCTION_TABLES)} tabel junction `M:N`**, **0 relasi `1:1` ketat**).",
        "",
        "- **Diagram Ringkas (PK & FK saja):** [`JagaRak_ERD_Ringkas.png`](JagaRak_ERD_Ringkas.png)",
        "- **Diagram Detail Lengkap (PNG):** [`JagaRak_ERD.png`](JagaRak_ERD.png)",
        "- **Diagram Vektor (SVG):** [`JagaRak_ERD.svg`](JagaRak_ERD.svg)",
        "- **Format DBML (`dbdiagram.io`):** [`JagaRak_ERD.dbml`](JagaRak_ERD.dbml)",
        "",
        "## 1. Daftar 7 Tabel Junction (`M:N`)",
        "| Tabel Junction | Menghubungkan |",
        "| :--- | :--- |",
    ]
    for jt, desc in JUNCTION_TABLES.items():
        lines.append(f"| `{jt}` | `{desc}` |")

    lines.extend(["", "## 2. Daftar Lengkap Relasi Foreign Key", "| No | Parent (`1` / `0..1`) | Child (`N`) | Kolom FK | Kardinalitas |", "| :---: | :--- | :--- | :--- | :---: |"])
    for i, fk in enumerate(fks, start=1):
        lines.append(f"| {i} | `{fk['to_table']}.{fk['to_col']}` | `{fk['from_table']}` | `{fk['from_col']}` | **`{fk['cardinality']}`** |")

    lines.extend(["", "## 3. Mermaid `erDiagram`", "```mermaid", "erDiagram"])
    for fk in fks:
        lines.append(f'    {fk["to_table"]} {fk["mermaid_rel"]} {fk["from_table"]} : "{fk["from_col"]} ({fk["cardinality"]})"')
    lines.append("```")
    return "\n".join(lines) + "\n"


def generate_dbml(tables_info: dict[str, dict[str, Any]], fks: list[dict[str, Any]]) -> str:
    lines = [
        "// JagaRak v2 — ERD (DBML untuk https://dbdiagram.io/d)",
        "// 33 Tabel | Geser kotak TableGroup sesuai layout JagaRak_ERD.png:",
        "//   Kiri: agent_ai_decisions (Ungu) + audit_notif_telegram (Teal)",
        "//   Tengah: master_data_hub (Biru)",
        "//   Kanan: inventory_stock_count (Hijau) + procurement_transfers (Oranye)",
        "",
        "Project JagaRak_v2 { database_type: 'MySQL' }",
        "",
    ]
    for col in COLUMNS:
        for grp in col:
            lines.append(f"// === {grp['title']} ===")
            for tname in grp["tables"]:
                t = tables_info[tname]
                lines.append(f"Table {tname} [headercolor: {grp['color']}] {{")
                for c in t["columns"]:
                    attrs = []
                    if c["pk"]:
                        attrs.append("pk")
                    if not c["nullable"] and not c["pk"]:
                        attrs.append("not null")
                    if c["uk"]:
                        attrs.append("unique")
                    astr = f" [{', '.join(attrs)}]" if attrs else ""
                    lines.append(f"  {c['name']} {c['type']}{astr}")
                if tname in JUNCTION_TABLES:
                    lines.append(f"  Note: 'M:N Junction ({JUNCTION_TABLES[tname]})'")
                lines.append("}")
                lines.append("")
            lines.append(f"TableGroup {grp['key']} [color: {grp['color']}] {{")
            for tname in grp["tables"]:
                lines.append(f"  {tname}")
            lines.append("}")
            lines.append("")
    lines.append("// === FOREIGN KEY RELATIONSHIPS ===")
    for fk in fks:
        lines.append(f"Ref: {fk['from_table']}.{fk['from_col']} > {fk['to_table']}.{fk['to_col']} // {fk['cardinality']}")
    return "\n".join(lines) + "\n"


def compute_layout(tables_info: dict[str, dict[str, Any]], *, compact: bool) -> dict[str, Any]:
    cw = 380 if compact else 420
    left_outer = 260
    right_outer = 280
    g01 = 360 if compact else 320
    g12 = 380 if compact else 340
    banner_h, dom_h, ch, rh, pad_b, gap_y, grp_gap = 180, 40, 34, (22 if compact else 20), 8, (18 if compact else 16), 28

    col_xs = [left_outer, left_outer + cw + g01, left_outer + cw + g01 + cw + g12]
    cards: dict[str, dict[str, Any]] = {}
    dom_boxes: list[dict[str, Any]] = []
    max_y = 0

    for ci, groups in enumerate(COLUMNS):
        x, y = col_xs[ci], banner_h + 20
        for gi, grp in enumerate(groups):
            if gi > 0:
                y += grp_gap
            dom_boxes.append({"grp": grp, "x": x, "y": y, "w": cw, "h": dom_h})
            y += dom_h + 12
            for tname in grp["tables"]:
                t = tables_info[tname]
                vis = [c for c in t["columns"] if c["pk"] or c["fk"]] if compact else t["columns"]
                if not vis:
                    vis = [t["columns"][0]]
                h = ch + len(vis) * rh + pad_b
                col_y = {c["name"]: y + ch + idx * rh + rh / 2.0 for idx, c in enumerate(vis)}
                cards[tname] = {"table": t, "vis": vis, "grp": grp, "ci": ci, "x": x, "y": y, "w": cw, "h": h, "col_y": col_y}
                y += h + gap_y
        max_y = max(max_y, y)

    return {"compact": compact, "w": col_xs[2] + cw + right_outer, "h": max_y + 40, "col_xs": col_xs, "cw": cw, "ch": ch, "rh": rh, "cards": cards, "dom_boxes": dom_boxes}


def route_fks(layout: dict[str, Any], fks: list[dict[str, Any]]) -> list[dict[str, Any]]:
    cards, col_xs, cw = layout["cards"], layout["col_xs"], layout["cw"]
    zones: dict[str, list[dict[str, Any]]] = {"ol": [], "g01": [], "g12": [], "or": [], "c1l": [], "c1r": []}
    for fk in fks:
        sc, dc = cards[fk["from_table"]]["ci"], cards[fk["to_table"]]["ci"]
        if sc == 0 and dc == 0:
            zones["ol"].append(fk)
        elif sc == 2 and dc == 2:
            zones["or"].append(fk)
        elif sc == 1 and dc == 1:
            zones["c1l" if fk["to_table"] in ("sectors", "branches") else "c1r"].append(fk)
        elif {sc, dc} == {0, 1}:
            zones["g01"].append(fk)
        elif {sc, dc} == {1, 2}:
            zones["g12"].append(fk)

    routed: list[dict[str, Any]] = []

    def add(fk, xc, xp, lx, sc_dir, sp_dir):
        yc = cards[fk["from_table"]]["col_y"][fk["from_col"]]
        yp = cards[fk["to_table"]]["col_y"][fk["to_col"]]
        routed.append({"fk": fk, "pts": [(xc, yc), (lx, yc), (lx, yp), (xp, yp)], "color": fk["color"], "cpt": (xc, yc), "cdir": sc_dir, "ppt": (xp, yp), "pdir": sp_dir})

    for i, fk in enumerate(zones["ol"]):
        add(fk, col_xs[0], col_xs[0], col_xs[0] - 32 - i * 18, -1, -1)
    for i, fk in enumerate(zones["or"]):
        add(fk, col_xs[2] + cw, col_xs[2] + cw, col_xs[2] + cw + 32 + i * 24, +1, +1)
    for i, fk in enumerate(zones["c1l"]):
        add(fk, col_xs[1], col_xs[1], col_xs[1] - 28 - i * 20, -1, -1)
    for i, fk in enumerate(zones["c1r"]):
        add(fk, col_xs[1] + cw, col_xs[1] + cw, col_xs[1] + cw + 28 + i * 20, +1, +1)
    for i, fk in enumerate(sorted(zones["g01"], key=lambda f: f["to_table"])):
        lx = col_xs[0] + cw + 30 + (i / max(1, len(zones["g01"]) - 1)) * (col_xs[1] - col_xs[0] - cw - 110)
        add(fk, col_xs[0] + cw if cards[fk["from_table"]]["ci"] == 0 else col_xs[1], col_xs[1] if cards[fk["to_table"]]["ci"] == 1 else col_xs[0] + cw, lx, +1 if cards[fk["from_table"]]["ci"] == 0 else -1, -1 if cards[fk["to_table"]]["ci"] == 1 else +1)
    for i, fk in enumerate(sorted(zones["g12"], key=lambda f: f["to_table"])):
        lx = col_xs[1] + cw + 80 + (i / max(1, len(zones["g12"]) - 1)) * (col_xs[2] - col_xs[1] - cw - 110)
        add(fk, col_xs[2] if cards[fk["from_table"]]["ci"] == 2 else col_xs[1] + cw, col_xs[1] + cw if cards[fk["to_table"]]["ci"] == 1 else col_xs[2], lx, -1 if cards[fk["from_table"]]["ci"] == 2 else +1, +1 if cards[fk["to_table"]]["ci"] == 1 else -1)
    return routed


def load_font(names: list[str], sz: int):
    for n in names:
        p = Path("C:/Windows/Fonts") / n
        if p.exists():
            return ImageFont.truetype(str(p), sz)
    return ImageFont.load_default()


def render_png(layout: dict[str, Any], routes: list[dict[str, Any]], fks: list[dict[str, Any]], out_path: Path) -> None:
    w, h, compact = layout["w"], layout["h"], layout["compact"]
    img = Image.new("RGB", (w, h), "#F8FAFC")
    draw = ImageDraw.Draw(img, "RGBA")
    ft = load_font(["segoeuib.ttf", "arialbd.ttf"], 28)
    fs = load_font(["segoeui.ttf", "arial.ttf"], 14)
    fd = load_font(["segoeuib.ttf", "arialbd.ttf"], 13)
    fcol = load_font(["consola.ttf", "cour.ttf"], 11 if compact else 10)
    fbadge = load_font(["segoeuib.ttf", "arialbd.ttf"], 8)
    opt_c = sum(1 for f in fks if f["nullable"])
    req_c = len(fks) - opt_c

    draw.rounded_rectangle([28, 18, w - 28, 162], radius=16, fill="#0F172A")
    mode = "RINGKAS (PK & FK saja)" if compact else "DETAIL LENGKAP (33 Tabel)"
    draw.text((58, 36), f"JagaRak v2 — Entity Relationship Diagram  •  {mode}", font=ft, fill="#FFFFFF")
    draw.text((58, 76), f"33 Tabel  •  {len(fks)} Foreign Key ({req_c} wajib 1:N, {opt_c} opsional 0..1:N)  •  {len(JUNCTION_TABLES)} Junction M:N  •  0 Relasi 1:1 ketat", font=fs, fill="#CBD5E1")
    draw.text((58, 108), "Notasi Crow's Foot:   || = 1 (wajib)     O| = 0..1 (opsional/NULL)     O< = N (banyak)     Badge M:N = Junction Table     Master Data di Tengah", font=fs, fill="#93C5FD")

    # Lines behind cards
    for r in routes:
        rgb = r["color"].lstrip("#")
        col = (int(rgb[0:2], 16), int(rgb[2:4], 16), int(rgb[4:6], 16), 190)
        draw.line(r["pts"], fill=col, width=2)
        cx, cy = r["cpt"]
        cd = r["cdir"]
        vx = cx + cd * 11
        draw.line([(vx, cy), (cx, cy - 6)], fill=col, width=2)
        draw.line([(vx, cy), (cx, cy + 6)], fill=col, width=2)
        draw.ellipse([cx + cd * 16 - 3.5, cy - 3.5, cx + cd * 16 + 3.5, cy + 3.5], fill="#F8FAFC", outline=col, width=2)
        px, py = r["ppt"]
        pd = r["pdir"]
        draw.line([(px + pd * 6, py - 6), (px + pd * 6, py + 6)], fill=col, width=2)
        if r["fk"]["nullable"]:
            draw.ellipse([px + pd * 13 - 3.5, py - 3.5, px + pd * 13 + 3.5, py + 3.5], fill="#F8FAFC", outline=col, width=2)
        else:
            draw.line([(px + pd * 11, py - 6), (px + pd * 11, py + 6)], fill=col, width=2)

    for db in layout["dom_boxes"]:
        g = db["grp"]
        draw.rounded_rectangle([db["x"], db["y"], db["x"] + db["w"], db["y"] + db["h"]], radius=10, fill=g["color"])
        draw.text((db["x"] + db["w"] / 2, db["y"] + db["h"] / 2), g["title"], font=fd, fill="#FFFFFF", anchor="mm")

    ch, rh = layout["ch"], layout["rh"]
    for tname, card in layout["cards"].items():
        g, x, y, cw, ht = card["grp"], card["x"], card["y"], card["w"], card["h"]
        draw.rounded_rectangle([x, y, x + cw, y + ht], radius=10, fill="#FFFFFF", outline=g["border"], width=2)
        draw.rounded_rectangle([x + 1, y + 1, x + cw - 1, y + ch], radius=9, fill=g["bg"])
        draw.line([(x, y + ch), (x + cw, y + ch)], fill=g["border"], width=1)
        draw.text((x + 12, y + ch / 2), tname, font=fd, fill=g["color"], anchor="lm")
        if tname in JUNCTION_TABLES:
            draw.rounded_rectangle([x + cw - 48, y + 8, x + cw - 10, y + 26], radius=4, fill="#4338CA")
            draw.text((x + cw - 29, y + 17), "M:N", font=fbadge, fill="#FFFFFF", anchor="mm")
        for ri, c in enumerate(card["vis"]):
            ry = y + ch + ri * rh
            if ri % 2 == 1:
                draw.rectangle([x + 2, ry, x + cw - 2, ry + rh], fill="#F8FAFC")
            if c["pk"]:
                draw.rounded_rectangle([x + 10, ry + 4, x + 32, ry + rh - 4], radius=3, fill="#FEF08A")
                draw.text((x + 21, ry + rh / 2), "PK", font=fbadge, fill="#854D0E", anchor="mm")
            elif c["fk"]:
                draw.rounded_rectangle([x + 10, ry + 4, x + 32, ry + rh - 4], radius=3, fill="#DBEAFE")
                draw.text((x + 21, ry + rh / 2), "FK", font=fbadge, fill="#1E40AF", anchor="mm")
            elif c["uk"]:
                draw.rounded_rectangle([x + 10, ry + 4, x + 32, ry + rh - 4], radius=3, fill="#E2E8F0")
                draw.text((x + 21, ry + rh / 2), "UK", font=fbadge, fill="#334155", anchor="mm")
            draw.text((x + 40, ry + rh / 2), c["name"] + (" (NULL)" if compact and c["fk"] and c["nullable"] else ""), font=fcol, fill="#0F172A", anchor="lm")
            right_txt = (f"→ {c['fk_targets'][0].split('.')[0]}" if (compact and c["fk"]) else ("" if compact else c["type"]))
            if right_txt:
                draw.text((x + cw - 10, ry + rh / 2), right_txt, font=fcol, fill="#64748B", anchor="rm")
    img.save(out_path, format="PNG", optimize=True)


def render_svg(layout: dict[str, Any], routes: list[dict[str, Any]], fks: list[dict[str, Any]]) -> str:
    w, h = layout["w"], layout["h"]
    parts = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}"><rect width="100%" height="100%" fill="#F8FAFC"/><rect x="28" y="18" width="{w - 56}" height="144" rx="16" fill="#0F172A"/><text x="58" y="64" font-family="Segoe UI,Arial" font-size="28" font-weight="700" fill="#FFF">JagaRak v2 — ERD Detail (33 Tabel, {len(fks)} FK)</text><text x="58" y="102" font-family="Segoe UI,Arial" font-size="14" fill="#CBD5E1">Crow\'s Foot: || = 1 wajib | O| = 0..1 opsional | O&lt; = N banyak | Master Data di Tengah</text>']
    for r in routes:
        ps = " ".join(f"{px:.1f},{py:.1f}" for px, py in r["pts"])
        parts.append(f'<polyline points="{ps}" fill="none" stroke="{r["color"]}" stroke-width="1.8" stroke-opacity="0.78"/>')
    for db in layout["dom_boxes"]:
        g = db["grp"]
        parts.append(f'<rect x="{db["x"]}" y="{db["y"]}" width="{db["w"]}" height="{db["h"]}" rx="10" fill="{g["color"]}"/><text x="{db["x"]+db["w"]/2}" y="{db["y"]+25}" font-family="Segoe UI,Arial" font-size="13" font-weight="700" fill="#FFF" text-anchor="middle">{escape(g["title"])}</text>')
    ch, rh = layout["ch"], layout["rh"]
    for tname, card in layout["cards"].items():
        g, x, y, cw, ht = card["grp"], card["x"], card["y"], card["w"], card["h"]
        parts.append(f'<rect x="{x}" y="{y}" width="{cw}" height="{ht}" rx="10" fill="#FFF" stroke="{g["border"]}" stroke-width="1.5"/><text x="{x+12}" y="{y+22}" font-family="Segoe UI,Arial" font-size="13" font-weight="700" fill="{g["color"]}">{escape(tname)}</text>')
        for ri, c in enumerate(card["vis"]):
            ry = y + ch + ri * rh
            parts.append(f'<text x="{x+14}" y="{ry+14}" font-family="Consolas,monospace" font-size="10.5" fill="#0F172A">{escape(c["name"])}</text><text x="{x+cw-10}" y="{ry+14}" font-family="Consolas,monospace" font-size="10" fill="#64748B" text-anchor="end">{escape(c["type"])}</text>')
    parts.append("</svg>")
    return "\n".join(parts)


def main() -> None:
    DOCS_DIR.mkdir(parents=True, exist_ok=True)
    tables_info, fks = collect_schema()
    assigned = [t for col in COLUMNS for grp in col for t in grp["tables"]]
    assert set(assigned) == set(tables_info.keys()), f"Mismatch: missing={set(tables_info.keys())-set(assigned)}, extra={set(assigned)-set(tables_info.keys())}"

    (DOCS_DIR / "ERD.md").write_text(generate_md(tables_info, fks), encoding="utf-8")
    (DOCS_DIR / "JagaRak_ERD.dbml").write_text(generate_dbml(tables_info, fks), encoding="utf-8")

    lf = compute_layout(tables_info, compact=False)
    rf = route_fks(lf, fks)
    (DOCS_DIR / "JagaRak_ERD.svg").write_text(render_svg(lf, rf, fks), encoding="utf-8")
    render_png(lf, rf, fks, DOCS_DIR / "JagaRak_ERD.png")

    lc = compute_layout(tables_info, compact=True)
    rc = route_fks(lc, fks)
    render_png(lc, rc, fks, DOCS_DIR / "JagaRak_ERD_Ringkas.png")
    print(f"Generated v2 ERD: {len(tables_info)} tables, {len(fks)} FKs, {len(JUNCTION_TABLES)} M:N junctions")


if __name__ == "__main__":
    main()
