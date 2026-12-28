def explain_approval(approval: dict, inventory: list[dict]) -> str:
    payload = approval["payload_json"]
    item = payload["items"][0]
    is_purchase = approval["action_type"] == "purchase_order"
    destination = payload["delivery_location_id" if is_purchase else "to_location_id"]
    stock = next(
        (
            row
            for row in inventory
            if row["product_id"] == item["product_id"] and row["location_id"] == destination
        ),
        None,
    )
    if stock is None:
        return "Data stok untuk usulan ini tidak ditemukan."

    action = f"beli dari {payload['supplier_name']}" if is_purchase else "transfer stok"
    return (
        f"Usulan: {action}, {stock['product_name']} sebanyak {item['qty']} "
        f"ke {stock['location_name']}. Stok di sana {stock['on_hand']}, "
        f"batas pesan ulang {stock['rop']}, sedang dipesan {stock['on_order']}. "
        f"Tingkat risiko: {approval['risk']}."
    )