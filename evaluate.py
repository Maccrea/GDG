from jagarak_ai.nlu.classifier import IntentClassifier

TEST_CASES = [
    ("barang apa saja yang kritis", "stok_kritis"),
    ("stok mana yang menipis", "stok_kritis"),
    ("usulan yang menunggu ada berapa", "persetujuan"),
    ("cek yang belum disetujui", "persetujuan"),
    ("siapa pemasok paling murah", "supplier"),
    ("lihat daftar pemasok", "supplier"),
    ("kamu itu siapa", "identitas"),
    ("apa tugas kamu", "identitas"),
    ("apa alasannya harus pesan", "alasan"),
    ("jelaskan kenapa ditransfer", "alasan"),
    ("tolong suruh tim mulai kerja", "jalankan"),
    ("jalankan rencana restock", "jalankan"),
    ("tim lagi ngapain sekarang", "aktivitas"),
    ("kamu sedang kerja apa", "aktivitas"),
    ("gimana kondisi gudang pusat", "gudang"),
    ("isi gudang sekarang berapa", "gudang"),
    ("harga emas hari ini", None),
    ("resep rendang enak", None),
    ("apa itu cinta", None),
    ("siapa presiden indonesia", None),
]

classifier = IntentClassifier()
correct = 0

for message, expected in TEST_CASES:
    predicted = classifier.predict(message)
    correct += predicted == expected
    if predicted != expected:
        print(f"SALAH: {message!r} -> {predicted}, harusnya {expected}")

print(f"Akurasi: {correct}/{len(TEST_CASES)} ({correct / len(TEST_CASES):.0%})")