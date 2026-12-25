"""
Generate complete per-endpoint API documentation for JagaRak v2:
- API_DOCS.md
- docs/JagaRak_API_Documentation.docx

Automatically covers 100% of operations in docs/openapi.json using real payloads from docs/sample_responses.json.
"""

import json
from pathlib import Path
from typing import Any

from docx import Document
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.oxml import parse_xml
from docx.oxml.ns import nsdecls
from docx.shared import Inches, Pt, RGBColor

BACKEND_ROOT = Path(__file__).resolve().parent.parent
OPENAPI_PATH = BACKEND_ROOT / "docs" / "openapi.json"
SAMPLES_PATH = BACKEND_ROOT / "docs" / "sample_responses.json"
MD_OUT_PATH = BACKEND_ROOT / "API_DOCS.md"
DOCX_OUT_PATH = BACKEND_ROOT / "docs" / "JagaRak_API_Documentation.docx"
BASE_URL = "https://api.jagarak.id"

ROLE_LABELS: dict[str, str] = {
    ("GET", "/health"): "Publik",
    ("GET", "/api/v1/health"): "Publik",
    ("POST", "/api/v1/auth/login"): "Publik",
    ("GET", "/api/v1/auth/me"): "Semua role",
    ("GET", "/api/v1/dashboard/summary"): "Semua (S filter cabang)",
    ("GET", "/api/v1/me/tasks"): "Semua (sesuai role & cabang)",
    ("POST", "/api/v1/tasks/{task_id}/complete"): "Sesuai assignee_role",
    ("GET", "/api/v1/notifications"): "Semua role",
    ("POST", "/api/v1/notifications/{notification_id}/read"): "Semua role",
    ("PATCH", "/api/v1/categories/{category_id}"): "M (ops_manager)",
    ("POST", "/api/v1/categories/{category_id}/preview"): "M (ops_manager)",
    ("POST", "/api/v1/products"): "M (ops_manager)",
    ("PATCH", "/api/v1/products/{product_id}"): "M (ops_manager)",
    ("POST", "/api/v1/suppliers"): "M (ops_manager)",
    ("PATCH", "/api/v1/suppliers/{supplier_id}"): "M (ops_manager)",
    ("GET", "/api/v1/inventory"): "Semua (S filter cabang)",
    ("GET", "/api/v1/inventory/{product_id}/{location_id}"): "Semua (S cabang sendiri)",
    ("POST", "/api/v1/stock-counts"): "M, I",
    ("POST", "/api/v1/stock-counts/{count_id}/items"): "M, I",
    ("POST", "/api/v1/stock-counts/{count_id}/submit"): "M, I",
    ("POST", "/api/v1/agent/runs"): "M (ops_manager)",
    ("GET", "/api/v1/agent/runs"): "M, I, P",
    ("POST", "/api/v1/agent/runs/{run_id}/cancel"): "M (ops_manager)",
    ("POST", "/api/v1/agent/runs/{run_id}/close"): "M (ops_manager)",
    ("GET", "/api/v1/briefs/{run_id}"): "M, P",
    ("GET", "/api/v1/briefs/items/{item_id}"): "M, P",
    ("POST", "/api/v1/briefs/{run_id}/telegram"): "M, P",
    ("GET", "/api/v1/approvals"): "M, P (filter can_decide)",
    ("GET", "/api/v1/approvals/{approval_id}"): "M, P",
    ("POST", "/api/v1/approvals/{approval_id}/approve"): "M, P (can_decide)",
    ("POST", "/api/v1/approvals/{approval_id}/modify"): "M, P (can_decide)",
    ("POST", "/api/v1/approvals/{approval_id}/reject"): "M, P (can_decide)",
    ("GET", "/api/v1/purchase-requisitions"): "M, W, P",
    ("GET", "/api/v1/purchase-orders"): "M, W, P",
    ("GET", "/api/v1/purchase-orders/{po_id}"): "M, W, P",
    ("POST", "/api/v1/purchase-orders/{po_id}/goods-receipts"): "W (warehouse_staff)",
    ("POST", "/api/v1/webhooks/supplier"): "Simulator (X-Signature HMAC)",
    ("GET", "/api/v1/transfers"): "M, W, P, S (S filter cabang)",
    ("POST", "/api/v1/transfers/{transfer_id}/dispatch"): "W (warehouse_staff)",
    ("POST", "/api/v1/transfers/{transfer_id}/receive"): "S (cabang tujuan)",
    ("GET", "/api/v1/audit-logs"): "M, I, P",
    ("GET", "/api/v1/telegram/logs"): "M, P",
    ("POST", "/api/v1/telegram/logs/{log_id}/resend"): "M (ops_manager)",
    ("GET", "/api/v1/telegram/settings"): "M (ops_manager)",
    ("PUT", "/api/v1/telegram/settings"): "M (ops_manager)",
    ("POST", "/api/v1/telegram/test"): "M (ops_manager)",
    ("POST", "/api/v1/dev/simulate"): "M (ops_manager)",
    ("POST", "/api/v1/dev/simulate/reset"): "M (ops_manager)",
    ("POST", "/api/v1/dev/fast-forward"): "M (DEMO_MODE=true)",
}


def trim_sample(obj: Any, max_items: int = 2) -> Any:
    if isinstance(obj, list):
        return [trim_sample(x, max_items) for x in obj[:max_items]]
    if isinstance(obj, dict):
        return {k: trim_sample(v, max_items) for k, v in obj.items()}
    return obj


def resolve_ref(schema: dict[str, Any], components: dict[str, Any]) -> dict[str, Any]:
    if "$ref" in schema:
        return components.get("schemas", {}).get(schema["$ref"].split("/")[-1], {})
    return schema


def fmt_type(schema: dict[str, Any], components: dict[str, Any]) -> str:
    if "$ref" in schema:
        return schema["$ref"].split("/")[-1]
    if "anyOf" in schema:
        parts = [fmt_type(s, components) for s in schema["anyOf"] if s.get("type") != "null"]
        return " | ".join(parts) if parts else "any"
    t = schema.get("type", "any")
    if t == "array":
        return f"array[{fmt_type(schema.get('items', {}), components)}]"
    if "enum" in schema:
        return " | ".join(f'"{v}"' for v in schema["enum"])
    return str(t)


def extract_params(op: dict[str, Any], components: dict[str, Any]) -> list[dict[str, str]]:
    rows: list[dict[str, str]] = []
    for p in op.get("parameters", []):
        if p.get("in") == "header" and p.get("name", "").lower() == "authorization":
            continue
        rows.append(
            {
                "name": p["name"],
                "location": p.get("in", "query"),
                "type": fmt_type(p.get("schema", {}), components),
                "required": "Wajib" if p.get("required") else "Opsional",
            }
        )
    req_body = op.get("requestBody")
    if req_body:
        js = req_body.get("content", {}).get("application/json", {}).get("schema", {})
        resolved = resolve_ref(js, components)
        if "anyOf" in resolved:
            for opt in resolved["anyOf"]:
                if opt.get("type") != "null":
                    resolved = resolve_ref(opt, components)
                    break
        req_fields = set(resolved.get("required", []))
        for fname, fschema in resolved.get("properties", {}).items():
            rows.append(
                {
                    "name": fname,
                    "location": "body (JSON)",
                    "type": fmt_type(fschema, components),
                    "required": "Wajib" if fname in req_fields else "Opsional",
                }
            )
    return rows


def set_cell_shading(cell, fill_hex: str) -> None:
    cell._tc.get_or_add_tcPr().append(parse_xml(f'<w:shd {nsdecls("w")} w:fill="{fill_hex}"/>'))


def set_table_borders(table) -> None:
    table._tbl.tblPr.append(
        parse_xml(
            f'<w:tblBorders {nsdecls("w")}>'
            '<w:top w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>'
            '<w:bottom w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>'
            '<w:left w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>'
            '<w:right w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>'
            '<w:insideH w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/>'
            '<w:insideV w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/>'
            "</w:tblBorders>"
        )
    )


def add_code_block(doc: Document, code_text: str) -> None:
    tbl = doc.add_table(rows=1, cols=1)
    tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    cell = tbl.cell(0, 0)
    cell.width = Inches(6.5)
    set_cell_shading(cell, "F1F5F9")
    cell._tc.get_or_add_tcPr().append(
        parse_xml(
            f'<w:tcBorders {nsdecls("w")}>'
            '<w:top w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>'
            '<w:bottom w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>'
            '<w:left w:val="single" w:sz="12" w:space="0" w:color="1A73E8"/>'
            '<w:right w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>'
            "</w:tcBorders>"
        )
    )
    p = cell.paragraphs[0]
    p.paragraph_format.space_before = Pt(3)
    p.paragraph_format.space_after = Pt(3)
    r = p.add_run(code_text)
    r.font.name = "Consolas"
    r.font.size = Pt(8.0)
    r.font.color.rgb = RGBColor(0x1E, 0x29, 0x3B)


def main() -> None:
    openapi = json.loads(OPENAPI_PATH.read_text(encoding="utf-8"))
    samples = json.loads(SAMPLES_PATH.read_text(encoding="utf-8"))
    ep_samples = samples["endpoints"]
    components = openapi.get("components", {})

    # Flatten operations grouped by OpenAPI tag
    grouped: dict[str, list[tuple[str, str, dict]]] = {}
    total_ops = 0
    for path, methods in openapi["paths"].items():
        for method, op in methods.items():
            tag = (op.get("tags") or ["Lainnya"])[0]
            grouped.setdefault(tag, []).append((method.upper(), path, op))
            total_ops += 1

    md: list[str] = [
        "# JagaRak v2 — API Documentation (Lengkap Per Endpoint)",
        "",
        f"Dokumentasi lengkap **Backend JagaRak v2 (Multi-Agent SCM)** mencakup seluruh **{total_ops} operasi endpoint** (`{len(openapi['paths'])}` path), **5 Role Login RBAC**, alur **10 langkah Multi-Agen + SSE**, serta **Integrasi Telegram**.",
        "",
        "## 1. 5 Akun Demo Login (`password` semua: `demo1234`)",
        "",
        "| ID | Nama | Email | Role | `branch_id` | Singkatan |",
        "| :--- | :--- | :--- | :--- | :---: | :---: |",
        "| `u-01` | Sari Kusuma | `manajer@jagarak.id` | `ops_manager` | `null` | `M` |",
        "| `u-02` | Rina Wulandari | `inventory@jagarak.id` | `inventory_staff` | `null` | `I` |",
        "| `u-03` | Dedi Pratama | `gudang@jagarak.id` | `warehouse_staff` | `null` | `W` |",
        "| `u-04` | Maya Anggraini | `procurement@jagarak.id` | `procurement_staff` | `null` | `P` |",
        "| `u-05` | Agus Setiawan | `toko@jagarak.id` | `store_staff` | `b-A` | `S` |",
        "",
        "### Format Error Seragam (`401` / `403` / `422`)",
        "```json",
        json.dumps(samples["errors"]["403_forbidden"]["response"], indent=2, ensure_ascii=False),
        "```",
        "",
        "---",
        "",
    ]

    doc = Document()
    doc.styles["Normal"].font.name = "Calibri"
    doc.styles["Normal"].font.size = Pt(10)
    tp = doc.add_heading("JagaRak v2 — API Documentation", level=0)
    tp.runs[0].font.color.rgb = RGBColor(0x1A, 0x73, 0xE8)
    doc.add_paragraph(
        f"Spesifikasi lengkap seluruh {total_ops} operasi endpoint API JagaRak v2 (5 Role RBAC, "
        "Multi-Agen 10 Langkah, SSE, Approval Gate, Stock Count, Tasks, Telegram & Demo Tools)."
    )

    acc_tbl = doc.add_table(rows=6, cols=5)
    acc_tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    set_table_borders(acc_tbl)
    for c_idx, htxt in enumerate(["ID", "Email", "Password", "Role", "branch_id"]):
        cell = acc_tbl.rows[0].cells[c_idx]
        cell.text = htxt
        cell.paragraphs[0].runs[0].bold = True
        set_cell_shading(cell, "DBEAFE")
    for r_idx, row_vals in enumerate([
        ("u-01", "manajer@jagarak.id", "demo1234", "ops_manager", "null"),
        ("u-02", "inventory@jagarak.id", "demo1234", "inventory_staff", "null"),
        ("u-03", "gudang@jagarak.id", "demo1234", "warehouse_staff", "null"),
        ("u-04", "procurement@jagarak.id", "demo1234", "procurement_staff", "null"),
        ("u-05", "toko@jagarak.id", "demo1234", "store_staff", "b-A"),
    ], start=1):
        for c_idx, v in enumerate(row_vals):
            acc_tbl.rows[r_idx].cells[c_idx].text = v
            acc_tbl.rows[r_idx].cells[c_idx].paragraphs[0].runs[0].font.size = Pt(9)

    doc.add_paragraph("")

    op_num = 0
    for tag, ops in grouped.items():
        md.extend([f"## {tag}", ""])
        gh = doc.add_heading(tag, level=1)
        gh.runs[0].font.color.rgb = RGBColor(0x0F, 0x17, 0x2A)

        for method, path, op in ops:
            op_num += 1
            title = op.get("summary") or f"{method} {path}"
            role_txt = ROLE_LABELS.get((method, path), "Semua role")
            params = extract_params(op, components)
            sample = ep_samples.get(f"{method} {path}", {})
            ex_path = sample.get("example_path") or path
            sc = sample.get("status_code", 200)

            curl_lines = [f"curl -X {method} {BASE_URL}{ex_path} \\"]
            if "X-Signature" in role_txt:
                curl_lines.append('  -H "X-Signature: YOUR_HMAC_SHA256" \\')
            elif role_txt != "Publik":
                curl_lines.append('  -H "Authorization: Bearer YOUR_JWT_TOKEN" \\')
            if sample.get("request") is not None:
                curl_lines.append('  -H "Content-Type: application/json" \\')
                curl_lines.append(f"  -d '{json.dumps(sample['request'], ensure_ascii=False)}'")
            else:
                curl_lines[-1] = curl_lines[-1].rstrip(" \\")
            curl_str = "\n".join(curl_lines)

            is_sse = path.endswith("/stream")
            if is_sse:
                evs = sample.get("events", [])[:5]
                resp_str = "\n\n".join(f"event: {e['event']}\ndata: {json.dumps(e['data'], ensure_ascii=False)}" for e in evs)
                resp_lbl = "200 OK (text/event-stream)"
            else:
                resp_str = json.dumps(trim_sample(sample.get("response", {}), max_items=2), indent=2, ensure_ascii=False)
                resp_lbl = f"{sc} {'Created' if sc == 201 else 'Accepted' if sc == 202 else 'OK'}"

            # Markdown
            md.extend([f"### {op_num}. {title}", f"**`{method} {path}`** · Role: **{role_txt}**", ""])
            if params:
                md.extend(["| Nama | Lokasi | Tipe | Wajib |", "| :--- | :--- | :--- | :--- |"])
                for pr in params:
                    md.append(f"| `{pr['name']}` | {pr['location']} | `{pr['type']}` | {pr['required']} |")
                md.append("")
            md.extend([
                "```bash", curl_str, "```", "",
                f"**Response ({resp_lbl}):**",
                f"```{'text' if is_sse else 'json'}", resp_str, "```", "",
                "---", "",
            ])

            # DOCX
            eh = doc.add_heading(f"{op_num}. {title}", level=2)
            eh.runs[0].font.color.rgb = RGBColor(0x1A, 0x73, 0xE8)
            mp = doc.add_paragraph()
            mr = mp.add_run(f"{method} {path}   |   Role: {role_txt}")
            mr.bold = True
            mr.font.name = "Consolas"
            mr.font.size = Pt(9.5)

            if params:
                pt = doc.add_table(rows=len(params) + 1, cols=4)
                pt.alignment = WD_TABLE_ALIGNMENT.CENTER
                set_table_borders(pt)
                for ci, ht in enumerate(["Nama", "Lokasi", "Tipe", "Wajib"]):
                    cell = pt.rows[0].cells[ci]
                    cell.text = ht
                    cell.paragraphs[0].runs[0].bold = True
                    set_cell_shading(cell, "E2E8F0")
                for ri, pr in enumerate(params, start=1):
                    for ci, val in enumerate([pr["name"], pr["location"], pr["type"], pr["required"]]):
                        pt.rows[ri].cells[ci].text = val
                        pt.rows[ri].cells[ci].paragraphs[0].runs[0].font.size = Pt(9)

            p_c = doc.add_paragraph()
            p_c.add_run("Example request:").bold = True
            add_code_block(doc, curl_str)

            p_r = doc.add_paragraph()
            p_r.add_run(f"Example response ({resp_lbl}):").bold = True
            add_code_block(doc, resp_str)
            doc.add_paragraph("")

    MD_OUT_PATH.write_text("\n".join(md), encoding="utf-8")
    doc.save(DOCX_OUT_PATH)
    print(f"Generated v2 API_DOCS.md & DOCX ({total_ops} operations across {len(openapi['paths'])} paths)")


if __name__ == "__main__":
    main()
