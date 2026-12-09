# Templat WhatsApp (Meta Cloud API)

Hantar semua templat di bawah ke Meta (WhatsApp Manager > Message templates) dengan bahasa **Malay (`ms`)**. Nama, urutan parameter `{{1}}`, `{{2}}`... dan kategori mesti **sama tepat** dengan `src/server/whatsapp/templates.ts`; jika tidak, penghantaran akan ditolak Meta. Jika anda ubah satu templat, kemas kini fail itu sekali.

Semua templat berkategori **Utility**, kecuali `byfix_kod` yang berkategori **Authentication**. Pautan dalam parameter ialah URL penuh (`PUBLIC_BASE_URL` + laluan). Badan templat Utility tidak boleh bermula atau berakhir dengan pembolehubah `{{n}}`, sebab itu setiap badan diakhiri teks tetap. Tiada parameter boleh bermula atau berakhir dengan baris baharu.

| Templat | Kategori | Bahasa | Bila dihantar |
|---|---|---|---|
| `byfix_diterima` | Utility | ms | Tiket dicipta (DITERIMA) |
| `byfix_kelulusan` | Utility | ms | Sebut harga baharu dihantar |
| `byfix_kelulusan_ingat` | Utility | ms | Sebut harga belum dijawab 24 jam |
| `byfix_tambahan_auto` | Utility | ms | Kerosakan tambahan diluluskan automatik (dalam had pelanggan) |
| `byfix_tunggu_part` | Utility | ms | Status Tunggu part |
| `byfix_part_lewat` | Utility | ms | Tarikh anggaran part sudah lepas |
| `byfix_siap` | Utility | ms | Siap diambil |
| `byfix_tidak_dapat` | Utility | ms | Tidak dapat dibaiki (ambil peranti, caj diagnosis) |
| `byfix_selesai` | Utility | ms | Selesai (invois, waranti, pautan ulasan) |
| `byfix_kod` | Authentication | ms | Kod pengesahan check-in `/daftar` |

Setiap templat dihantar kepada nombor utama **dan** nombor alternatif pelanggan (jika ada).

---

## byfix_diterima

Kategori: Utility. Bahasa: ms.

Parameter: 1 `nama`, 2 `no_tiket`, 3 `model`, 4 `anggaran_siap`, 5 `link_status`

Badan:

```
Hai {{1}}, BYFIX telah menerima peranti anda. No. tiket: {{2}}. Peranti: {{3}}. Anggaran siap: {{4}}. Semak status bila-bila masa di {{5}} Terima kasih kerana memilih Byfix.
```

Contoh:

> Hai Aminah, BYFIX telah menerima peranti anda. No. tiket: R-2612-0003. Peranti: Apple iPhone 11. Anggaran siap: 20 Dis 2026. Semak status bila-bila masa di https://byfix.example/t/AbC123... Terima kasih kerana memilih Byfix.

## byfix_kelulusan

Kategori: Utility. Bahasa: ms.

Parameter: 1 `no_tiket`, 2 `model`, 3 `harga_baru`, 4 `link_kelulusan`

Badan:

```
Tiket {{1}} ({{2}}): technician kami telah semak peranti anda. Harga baharu: {{3}}. Sila lihat butiran dan beri persetujuan anda di {{4}} Sebarang pertanyaan, balas mesej ini.
```

Contoh:

> Tiket R-2612-0003 (Apple iPhone 11): technician kami telah semak peranti anda. Harga baharu: RM 330.00. Sila lihat butiran dan beri persetujuan anda di https://byfix.example/q/Xy9... Sebarang pertanyaan, balas mesej ini.

## byfix_kelulusan_ingat

Kategori: Utility. Bahasa: ms.

Parameter: 1 `no_tiket`, 2 `link_kelulusan`

Badan:

```
Peringatan: tiket {{1}} masih menunggu keputusan anda. Repair tidak diteruskan sehingga anda bersetuju. Sila jawab di {{2}} Sebarang pertanyaan, balas mesej ini.
```

Contoh:

> Peringatan: tiket R-2612-0003 masih menunggu keputusan anda. Repair tidak diteruskan sehingga anda bersetuju. Sila jawab di https://byfix.example/q/Xy9... Sebarang pertanyaan, balas mesej ini.

## byfix_tambahan_auto

Kategori: Utility. Bahasa: ms.

Parameter: 1 `no_tiket`, 2 `perkara`, 3 `harga`, 4 `jumlah_baru`, 5 `link_status`

Dihantar setiap kali kerosakan tambahan diluluskan secara automatik kerana jumlah semua tambahan pada tiket masih dalam had "tanpa dihubungi" yang pelanggan benarkan semasa check-in. Pelanggan tidak perlu menjawab.

Badan:

```
Makluman tiket {{1}}: technician kami menjumpai kerosakan tambahan ({{2}}) dengan caj {{3}}. Ia diluluskan secara automatik kerana masih dalam had yang anda benarkan. Jumlah baharu: {{4}}. Butiran: {{5}} Sebarang pertanyaan, balas mesej ini.
```

Contoh:

> Makluman tiket R-2612-0003: technician kami menjumpai kerosakan tambahan (Bateri kembung) dengan caj RM 30.00. Ia diluluskan secara automatik kerana masih dalam had yang anda benarkan. Jumlah baharu: RM 280.00. Butiran: https://byfix.example/t/AbC123... Sebarang pertanyaan, balas mesej ini.

## byfix_tunggu_part

Kategori: Utility. Bahasa: ms.

Parameter: 1 `no_tiket`, 2 `tarikh_anggaran`, 3 `link_status`

Badan:

```
Tiket {{1}}: repair anda sedang menunggu alat ganti. Anggaran alat ganti sampai: {{2}}. Status terkini: {{3}} Sebarang pertanyaan, balas mesej ini.
```

Contoh:

> Tiket R-2612-0003: repair anda sedang menunggu alat ganti. Anggaran alat ganti sampai: 22 Dis 2026. Status terkini: https://byfix.example/t/AbC123... Sebarang pertanyaan, balas mesej ini.

## byfix_part_lewat

Kategori: Utility. Bahasa: ms.

Parameter: 1 `no_tiket`, 2 `link_status`

Badan:

```
Tiket {{1}}: alat ganti anda lewat daripada tarikh yang dijangka. Kami sedang menyemaknya dan akan menghubungi anda. Status terkini: {{2}} Sebarang pertanyaan, balas mesej ini.
```

Contoh:

> Tiket R-2612-0003: alat ganti anda lewat daripada tarikh yang dijangka. Kami sedang menyemaknya dan akan menghubungi anda. Status terkini: https://byfix.example/t/AbC123... Sebarang pertanyaan, balas mesej ini.

## byfix_siap

Kategori: Utility. Bahasa: ms.

Parameter: 1 `no_tiket`, 2 `model`, 3 `baki`, 4 `link_status`

Badan:

```
Berita baik! Tiket {{1}}: {{2}} anda sudah siap dan boleh diambil di BYFIX. Baki untuk dibayar: {{3}}. Butiran: {{4}} Terima kasih kerana memilih Byfix.
```

Contoh:

> Berita baik! Tiket R-2612-0003: Apple iPhone 11 anda sudah siap dan boleh diambil di BYFIX. Baki untuk dibayar: RM 330.00. Butiran: https://byfix.example/t/AbC123... Terima kasih kerana memilih Byfix.

## byfix_tidak_dapat

Kategori: Utility. Bahasa: ms.

Parameter: 1 `no_tiket`, 2 `model`, 3 `caj`, 4 `link_status`

`caj` ialah yuran diagnosis (RM 20 pelanggan baharu, RM 10 pelanggan lama). Deposit (jika ada) ditolak semasa bayaran di kaunter dan dipaparkan di halaman status.

Badan:

```
Maaf, tiket {{1}}: {{2}} anda tidak dapat dibaiki. Sila ambil peranti anda di BYFIX. Caj diagnosis: {{3}}. Butiran: {{4}} Sebarang pertanyaan, balas mesej ini.
```

Contoh:

> Maaf, tiket R-2612-0003: Apple iPhone 11 anda tidak dapat dibaiki. Sila ambil peranti anda di BYFIX. Caj diagnosis: RM 20.00. Butiran: https://byfix.example/t/AbC123... Sebarang pertanyaan, balas mesej ini.

## byfix_selesai

Kategori: Utility. Bahasa: ms.

Parameter: 1 `no_tiket`, 2 `jumlah`, 3 `waranti_hingga`, 4 `link_status`, 5 `link_review`

Badan:

```
Terima kasih! Tiket {{1}} telah selesai. Jumlah dibayar: {{2}}. Waranti sehingga: {{3}}. Invois dan kad waranti: {{4}}. Jika anda berpuas hati, bantu kami dengan ulasan Google: {{5}} Terima kasih kerana memilih Byfix.
```

Contoh:

> Terima kasih! Tiket R-2612-0003 telah selesai. Jumlah dibayar: RM 330.00. Waranti sehingga: 20 Mac 2027. Invois dan kad waranti: https://byfix.example/t/AbC123... Jika anda berpuas hati, bantu kami dengan ulasan Google: https://g.page/r/xxxx/review Terima kasih kerana memilih Byfix.

Nota kategori: permintaan ulasan boleh menyebabkan Meta mengklasifikasi semula `byfix_selesai` sebagai **Marketing** (kos dan syarat berbeza). Jika itu berlaku, pelan sandaran: buang ayat ulasan ({{5}}) daripada templat (parameter ke-5 dibuang di `templates.ts` dan `notifications.ts`), dan hantar pautan ulasan sebagai mesej teks biasa berasingan dalam tetingkap 24 jam perbualan.

`link_review` diambil daripada `GOOGLE_REVIEW_URL`, yang **wajib** di produksi: pelayan enggan bermula jika ia kosong. Jika ia kosong ketika menghantar, mesej tidak dihantar ke Meta; ia direkod gagal ("GOOGLE_REVIEW_URL belum ditetapkan") dan boleh dihantar semula selepas ditetapkan.

## byfix_kod

Kategori: **Authentication**. Bahasa: ms.

Parameter: 1 `kod`

Badan (Authentication menggunakan teks tetap Meta; pilih bahasa Malay dan hidupkan "Add security recommendation" serta "Code expiry" mengikut keperluan):

```
{{1}} ialah kod pengesahan anda.
```

Contoh:

> 482913 ialah kod pengesahan anda.

Semakan format Meta: templat Authentication tidak boleh diberi teks badan sendiri. Meta menetapkan teks tetap ("`{{1}}` ialah kod pengesahan anda." dalam bahasa dipilih), maka teks di atas hanyalah paparan; pilihan yang ada hanyalah nasihat keselamatan, tempoh luput kod dan butang Copy code. Ia tidak tertakluk kepada peraturan "badan tidak boleh bermula/berakhir dengan pembolehubah". Sahkan teks Malay yang dijana Meta semasa penghantaran.

Nota: pelayan menghantar kod sebagai parameter badan dan juga parameter butang "Copy code" (URL button, indeks 0), seperti yang diwajibkan Meta untuk templat Authentication. Kod sah selama 5 minit.
