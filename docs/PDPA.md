# Pematuhan PDPA - BYFIX SDN BHD

Akta Perlindungan Data Peribadi 2010 (dipinda 2024). Dokumen ini dikemas kini oleh pemilik apabila amalan berubah.

## Pegawai Perlindungan Data (DPO)

Pemilik BYFIX SDN BHD ialah DPO. Telefon: 011-5894 9041. E-mel: **TODO owner: emel DPO** (belum dibekalkan; diisi dalam `src/content/notis-privasi.ts`).

## Pemproses data

| Pemproses | Tujuan | Status |
|---|---|---|
| Pembekal hosting | Pelayan aplikasi dan pangkalan data (rantau Asia Tenggara diutamakan) | Aktif |
| Storan S3 | Gambar peranti, tandatangan, media sebut harga | Aktif |
| Meta WhatsApp Cloud API | Notifikasi status dan inbox WhatsApp | Aktif |
| HitPay | Gateway bayaran | Akan datang (Peringkat 2) |
| Bukku / Kirawan | Perakaunan dan e-Invois | Akan datang (Peringkat 2/3) |

## Jadual simpanan (retention)

| Data | Tempoh | Pelaksanaan |
|---|---|---|
| Maklumat peribadi pelanggan | Dianonimkan selepas 3 tahun tidak aktif (tiada tiket, aktiviti tiket, mesej masuk atau draf check-in terbuka) | Kerja berjadual `anonymiseInactive`; pelanggan dengan tiket belum selesai/dibatalkan dilangkau; jumlah bayaran dan nombor tiket kekal |
| Peranti tidak diambil (tiket belum Selesai/Dibatalkan) | Pelanggan tidak dianonimkan selagi tiket terbuka | Keputusan pemilik: tempoh pelupusan peranti terbiar belum ditetapkan |
| Rekod persetujuan dan permintaan data | Disimpan selepas pelanggan dianonimkan (bukti pematuhan, tanpa maklumat pengenalan) | Keputusan pemilik |
| Gambar peranti | Dipadam selepas waranti tamat, atau 30 hari selepas bayaran jika tiada waranti | Kerja berjadual `photosPurge` |
| Draf check-in | Disimpan 24 jam | Kerja berjadual `purgeStaleDrafts` |
| Password peranti | Dipadam apabila tiket Selesai / Dibatalkan, atau Tidak Dapat Dibaiki dan peranti telah diambil | Mengikut aliran tiket |
| Log audit | Disimpan 7 tahun | Tiada pemadaman automatik |

Nilai-nilai di atas ialah keputusan pemilik dan boleh diubah oleh pemilik.

## Hak data subjek

- Akses dan mudah alih: OWNER/MANAGER boleh eksport (PDF + JSON) di profil pelanggan > Data peribadi. Eksport tidak termasuk password, corak, nota staf, kos dan margin. Setiap eksport direkod dalam log audit.
- Pembetulan: dilakukan terus oleh pemilik; skrin staf untuk menyunting profil belum disediakan (hanya tag boleh diubah).
- Tarik balik pemasaran: pelanggan balas STOP / BERHENTI / UNSUBSCRIBE atau melalui staf: menandakan permintaan "Tarik balik pemasaran" sebagai selesai di /pdpa merekod penarikan balik persetujuan serta-merta. Notifikasi status repair tetap dihantar.
- Setiap permintaan direkod di halaman /pdpa (pemilik sahaja) dengan tarikh diterima dan tarikh selesai.

## Senarai semak pelanggaran data

1. Hentikan kebocoran (tukar kata laluan, batalkan sesi, putuskan akses terjejas).
2. Rekod insiden di /pdpa: masa ditemui, penerangan, bilangan terjejas, adakah kemudaratan ketara.
3. Maklumkan Pesuruhjaya PDP dalam 72 jam dari masa ditemui.
4. Jika kemudaratan ketara, maklumkan pelanggan terjejas dalam 7 hari selepas Pesuruhjaya dimaklumkan.
5. Tandakan tarikh pemberitahuan di /pdpa; sistem mengira tarikh akhir.
6. Siasat punca, baiki, dan kemas kini dokumen ini jika perlu.

## Nota anonimisasi

- Nombor pelanggan pada mesej notifikasi tiketnya sendiri dan mesej tanpa tiket diganti `anon-<id>`; semua perbualan inbox yang dipautkan dinamakan semula.
- Jika pelanggan pernah menjadi nombor alternatif pada tiket pelanggan lain, nombor itu pada tiket pelanggan lain tidak diubah (tiket itu milik pelanggan lain dan kekal aktif mengikut jadualnya sendiri).
