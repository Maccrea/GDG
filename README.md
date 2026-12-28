# JagaRak AI

Lapisan percakapan untuk agen JagaRak. Klasifikasi maksud pesan memakai Naive Bayes yang ditulis sendiri, tanpa LLM. Data dan proses agen diambil dari API backend JagaRak.

## Menjalankan

    pip install -r requirements.txt
    uvicorn app:app --reload

## Endpoint

`POST /chat` dengan header `Authorization: Bearer <token>`

    {"agent_id": "ino", "message": "stok yang kritis apa"}

## Penggunaan AI

Kode disusun dengan bantuan Claude (Anthropic).