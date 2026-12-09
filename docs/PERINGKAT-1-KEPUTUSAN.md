# Peringkat 1 — Keputusan pembina & perkara tertunggak

Rekod keputusan yang dibuat bagi pihak owner semasa pembinaan Peringkat 1, dan perkara kecil yang ditangguh. Semak dan ubah mana-mana yang tidak sesuai.

## Keputusan (rulings)

| # | Keputusan | Kos jika salah |
|---|---|---|
| R1 | Halaman `/` sementara dibuang; `/` kini papan "Hari ini" staf | Ubah kecil ujian |
| R2 | Nombor giliran format `A001`, set semula setiap hari (waktu KL) | Remeh |
| R3 | Ujian guna Postgres tempatan; `docker-compose.yml` kekal untuk owner | Tiada |
| R4 | Aplikasi di akar repo | Tiada |
| R5 | Commit menamakan model sebenar yang menulisnya | Kosmetik |
| R6 | `warrantyEndsAt` dikira semasa rekod bayaran, kalendar KL, akhir bulan dihadkan | Tiada |
| R7 | Model persetujuan (Consent) dicipta semasa check-in (Tugasan 10) | Kecil |
| R8 | Log audit minimum dicipta awal (Tugasan 10) dan diluaskan dalam PDPA | Kecil |
| R9 | Tempoh jaminan: gred dipilih customer → pilihan kaunter → senarai harga → 3 bulan | Tukar satu baris |
| R10 | Kaunter boleh rekod bayaran & lihat papan/tiket (tanpa lihat password) | Ketatkan kebenaran |
| R11 | Pembersihan gambar selepas jaminan simpan tandatangan check-in, padam media sebut harga | Storan kecil |
| R12 | Override sekali guna, terikat pada syarat, luput 10 minit | Manager luluskan semula |
| R13 | Amaran IMEI pemilik lain hanya tunjuk 4 digit akhir (••••8888), maks 3 | Staf perlu tanya lebih |
| R14 | Pautan papan pemuka "lepas anggaran siap" guna `?filter=eta`; "Lewat" kekal semua yang lewat | Tukar nama parameter |
| R15 | Inbox "Belum diambil" = belum ada staf ambil (walaupun sudah dibuka) | Kiraan sedikit tinggi |
| R16 | Customer tandatangan terma semasa check-in; persetujuan harga melalui sebut harga/kaunter | Tambah tandatangan kedua semasa ambil |
| R17 | Senarai harga dalam auto-balas Jumaat & video sebut harga → Fasa 2 | Customer tanya staf hari Sabtu |
| R18 | Senarai semak ujian selepas repair wajib sebelum "Siap diambil"; backup disulitkan dalam DEPLOY.md | — |
| R19 | Anonimkan (3 tahun tak aktif) turut padam IMEI & nota staf | Hilang data semakan penipuan lama |
| R20 | `GOOGLE_REVIEW_URL` wajib di production | — |
| R21 | Perkara kecil di bawah ditangguh, tiada pusingan pembaikan kedua | Pengukuhan kecil kemudian |

## Wajar dibaiki sebelum go-live (kecil)

- Staf yang wajib tukar password masih boleh capai ikrar privasi, muat naik gambar dan kiraan inbox sebelum tukar.
- `/q`: semakan nombor ditaip berlaku sebelum semakan sebut harga masih aktif (dihadkan kadar; impak rendah).
- Tukar password sendiri: tiada had cubaan password semasa salah.
- Password minimum semasa cipta staf 8 aksara (tukar/reset: 10).

## Boleh tunggu

- Escape menutup semua dialog bersarang (belum ada dialog bersarang).
- `createQuoteAction` "Harga tidak sah" dipaparkan sebagai ralat umum; paparan "/3" gambar SELEPAS vs had 10.
- Ujian tambahan: had kadar sebut harga/IMEI, buang tag.
- Carian: `%` dan `_` tidak di-escape; hasil carian lama boleh muncul jika menaip laju.
- `runJobs` satu transaksi panjang (pool DB perlu > 1 sambungan); pembersihan gambar boleh tersangkut jika storan sentiasa gagal.
- Tiket boleh tersambung kepada customer yang baru dianonimkan (tingkap milisaat); `signatureKey` tergantung selepas anonimkan.
- Kiraan claim peranti sentiasa 0 sehingga modul claim (Fasa 2).
- `/api/tv/state` tiada had kadar (token ≥ 24 aksara sudah wajib); token TV dalam URL muncul dalam log akses.
- Ujian boleh tersalah guna klien WhatsApp sebenar jika `.env` pembangunan ada `WA_*`.
