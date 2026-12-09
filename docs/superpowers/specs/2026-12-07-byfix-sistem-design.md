# Sistem Byfix — Reka Bentuk (Design Doc)

Tarikh: 7 Dis 2026 · Status: Draf untuk kelulusan owner (Peringkat 1 tidak tersekat oleh perkara tertunggak §11)
Syarikat: BYFIX SDN BHD (1617259-P), Ground Floor MT 693, Jalan Penara Jaya, 78300 Masjid Tanah, Melaka

> Penanda **[Panggilan Claude]** = keputusan yang dibuat oleh Claude semasa perbincangan, bukan dipersetujui secara jelas oleh owner. Boleh disemak semula.

---

## 1. Tujuan & kenapa

Byfix ialah kedai repair telefon dengan **7 staf**, **satu kedai sahaja** (tiada cawangan — sistem tidak perlu sokongan multi-outlet). Staf termasuk **3 technician** (seorang turut menjaga kaunter), **1 admin media sosial** dan **1 manager**. Sekarang technician buat dua kerja (baiki + admin) dan admin selalu tercicir. Masalah sebenar yang owner senaraikan:

1. Borang servis fizikal (BSB-P04-F01) terlalu banyak untuk diimbas.
2. Medan "Bagaimana anda mengetahui kami" selalu tak ditanya/dicatat.
3. Gambar sebelum/selepas tak diambil kerana technician tak sempat atau lupa.
4. Lambat update customer.
5. Fon tersidai lama kerana part supplier lewat, customer tak diupdate.
6. Layan pembeli aksesori mengganggu repair (tiada salesperson).
7. Cari sejarah claim customer ambil masa.
8. Technician tanya terlalu banyak soalan (model, masuk air, macam mana pecah) — customer rimas.
9. Hari Jumaat (cuti) tiada siapa jawab WhatsApp/call tentang status.
10. Tak sempat minta Google review / feedback.
11. Kerosakan tambahan diterangkan melalui WhatsApp yang panjang; customer kadang tiada fon lain atau tak angkat call.

**Prinsip reka bentuk:** pindahkan kerja kepada customer (isi sendiri), jadikan langkah penting *wajib* (sistem tak benarkan langkau), dan automatikkan pemberitahuan. Technician hanya menekan butang.

**Kejayaan bermaksud:** tiada borang kertas; setiap tiket ada sumber customer + gambar sebelum/selepas; customer tahu status tanpa perlu bertanya; tiada fon "Tunggu part" tanpa tarikh anggaran; jualan auto masuk Bukku tanpa key-in.

## 2. Matlamat, bukan matlamat, anti-matlamat

**Matlamat (keseluruhan, ikut fasa):** repair digital end-to-end, claim/aduan, CRM, POS, sambungan Bukku, apps customer (status, bayaran, point, kedai aksesori, drive-thru).

**Bukan matlamat:**
- Gaji, cuti, KWSP/PERKESO/PCB — kekal di **MySyarikat**.
- Perakaunan & e-Invois LHDN — kekal di **Bukku**.
- Apps native di App Store/Play Store pada Fasa 1.
- Tempahan Lalamove/Grab automatik melalui API (kemudian, jika jumlah claim berbaloi).

**Anti-matlamat (gagal walaupun "berfungsi"):**
- Technician terpaksa menaip lebih banyak daripada borang kertas.
- Customer perlu muat turun apps untuk check-in atau meluluskan harga.
- Staf terpaksa key-in jualan dua kali (Byfix + Bukku).
- Password customer boleh dilihat oleh sesiapa sahaja atau kekal selepas pickup.

## 3. Kekangan

- Kedai kecil: 2 technician di lantai, seorang jaga kaunter. Setiap langkah kaunter sasaran ≤1 minit untuk technician.
- Bahasa antara muka: **Bahasa Melayu** (staf & customer).
- **Tema: merah, putih & hitam, gaya gelap premium** (latar hitam, kad kelabu gelap, teks putih, aksen merah BYFIX).
- Bukku: Open API hanya pada pelan **Grow** ke atas.
- PDPA 2010 terpakai pada data customer.
- Customer mungkin tiada fon lain semasa repair → mesti ada nombor alternatif keluarga.
- Kedai tutup hari Jumaat.
- Jumlah: ~500–600 tiket repair sebulan; sasaran lead ~1,500 sebulan (Fasa 2).
- Bajet WhatsApp anggaran ~RM550–700 sebulan (Meta Cloud API terus, tiada yuran BSP). **[Panggilan Claude]** notifikasi WhatsApp hanya untuk status utama (Diterima, Menunggu kelulusan, Tunggu part + kelewatan, Siap diambil, Selesai + invois/review digabung); status lain kelihatan di link tiket sahaja.

## 4. Pendekatan yang dipertimbangkan

| Pendekatan | Kebaikan | Keburukan |
|---|---|---|
| **A. Sambung Baiki POS** (prototaip yang owner bina sendiri dengan Claude) | Intake 6 langkah, skrin Sell, amaran repair-in-progress sudah wujud | Dibina sebagai prototaip/demo; terikat pada struktur lama |
| **B. Bina baru sebagai web app (PWA)** — satu sistem untuk staf (tablet) & customer (link WhatsApp / Add to Home Screen) | Customer tak perlu muat turun apa-apa; link boleh dibuka keluarga; satu kod; boleh dibungkus jadi apps store pada Fasa 2 | Lebih lama di awal berbanding A |
| C. Langgan software repair sedia ada (cth. RepairDesk) | Boleh guna segera | Tak ikut peraturan Byfix, kebanyakan English, sambungan Bukku tak pasti, apps customer tak boleh dibina di atasnya |
| (Ditolak) Apps native dari hari pertama | — | Kos tinggi, kelulusan store, tak selesaikan masalah kaunter lebih cepat |

**Dipilih: B** (owner). Baiki POS boleh dirujuk untuk idea UI dan aliran intake; builder boleh guna semula komponen jika sesuai, tetapi sistem Byfix ialah kod baru.

## 5. Fasa

- **Fasa 1 — Operasi kedai:** check-in, tiket repair, gambar wajib, status + notifikasi, kelulusan kerosakan tambahan, caj diagnosis, claim & pickup/hantar, aduan (direkod staf), CRM asas, POS, sambungan Bukku, laporan owner, privasi.
- **Fasa 2 — Apps customer:** log masuk customer, status semua tiket, bayaran online (FPX/kad/DuitNow QR), approve sebut harga dalam apps, point, semak harga part & upah, aduan sendiri, follow-up automatik & broadcast ikut segmen, booking slot temujanji, bungkus jadi apps store.
- **Fasa 3 — Jualan:** kedai aksesori/tempered glass (add-on), order part & aksesori, drive-thru, referral.

Dokumen ini memperincikan Fasa 1 dan menetapkan arah Fasa 2–3.

## 6. Peranan pengguna

- **Owner:** semua; laporan; tetapan harga, produk, polisi.
- **Manager:** sama seperti owner kecuali tetapan sistem; pantau tiket tertunggak, aduan, claim/refund.
- **Admin media sosial** (bekerja di kedai): inbox WhatsApp (9041) **dikongsi dengan manager** — kedua-duanya dapat alert mesej baru; mesej boleh diambil (assign) supaya tidak dijawab dua kali; status tiket kelihatan di sebelah chat. Hari Jumaat (tutup): auto-reply status + harga dari senarai harga, dijawab manusia hari berikutnya. Juga: lead & laporan sumber (TikTok), templat mesej, broadcast; tiada akses password customer.
- **Technician:** tiket yang ditugaskan, status, gambar, sebut harga tambahan, keputusan claim/refund.
- **Kaunter/Salesperson:** check-in, POS, pickup, tutup kaunter harian.
- **Customer:** check-in sendiri, lihat status, luluskan harga, (Fasa 2) apps penuh.
- **Kenalan alternatif (keluarga):** terima update & boleh luluskan sebut harga melalui link.

Seorang staf boleh pegang lebih daripada satu peranan.

## 7. Aliran Fasa 1

### 7.1 Check-in (menggantikan borang BSB-P04-F01)

Customer isi sendiri melalui **QR di kaunter / tablet kaunter**. Customer lama: taip nombor telefon → sistem hantar **kod 6 digit ke WhatsApp** nombor itu → selepas kod betul, nama, sejarah & (Fasa 2) point dipaparkan dan diisi automatik. Tanpa kod hanya sapaan bertopeng (`A*** A***`) dipaparkan — melindungi data daripada orang lain yang menaip nombor tersebut (PDPA). Customer tanpa telefon lain: staf kaunter sahkan secara bersemuka. **Tiada gambar atau nombor IC dikumpul untuk repair** (prinsip data minimum); imbasan IC hanya untuk trade-in (Fasa 3).

| Medan borang lama | Dalam sistem |
|---|---|
| Nama, nombor telefon, alamat, email | Customer isi; auto untuk customer lama |
| Temujanji: Appointment / Walk-in | Auto (Walk-in kecuali ada booking — booking ialah Fasa 2) |
| Tarikh hantar | Auto |
| Bagaimana anda mengetahui kami (Kenalan/FB/IG/TT/Website/Flyers/Lain-lain) | **Wajib** untuk customer baru |
| Nama salesperson | Staf yang log masuk |
| Nama technician | Dipilih dari senarai |
| Tarikh & masa siap | Anggaran; amaran jika terlepas |
| Model peranti | Pilih jenama → model dari senarai |
| IMEI | Imbas dengan kamera (\*#06#) atau taip |
| Harga | Harga dipersetujui (lihat 7.2) |
| Deposit (jika ada) | Tunai/online; masuk Bukku |
| Tempoh jaminan 1/3/6 bulan | Pilih; tarikh tamat dikira auto |
| Password (corak 3×3 / PIN) | Lukis/taip di skrin; lihat §7.10 |

**Medan baru:**
- Masalah/kerosakan (pilihan: skrin pecah, bateri, tak boleh cas, masuk air, dll.) + "Macam mana boleh rosak" + "Pernah masuk air?" — diisi customer, supaya technician tak perlu tanya.
- **Nombor alternatif + hubungan** (cth. Isteri) — menerima update dan boleh meluluskan.
- **Had kerja tambahan tanpa dihubungi: RM ___** (pilihan).
- Adakah repair perlukan password? (lihat §7.10)
- Checklist keadaan fon (skrin, butang, kamera, Face ID/cap jari, speaker, cas, badan).
- Persetujuan T&C + **tandatangan digital**.
- Paparan caj diagnosis (lihat 7.5).

**Technician di kaunter (~1 minit):** semak jawapan, ambil **3 gambar SEBELUM (wajib — tiket tak boleh disimpan tanpa)**, sahkan harga & deposit. Customer terima tiket melalui WhatsApp.

**Amaran:** jika nombor telefon ada tiket aktif, tunjuk amaran "Sudah ada repair dalam proses" (seperti Baiki POS).

### 7.2 Harga dipersetujui

Byfix ada **senarai harga tetap** untuk kebanyakan repair (model × jenis repair → harga). Sistem simpan senarai ini; semasa check-in, pilih model + masalah → harga keluar automatik dan menjadi harga dipersetujui.

Untuk kerosakan yang belum diketahui (cth. fon mati total) atau tiada dalam senarai: **[Panggilan Claude]** harga ditanda "Selepas diagnosis"; customer hanya bersetuju dengan caj diagnosis semasa check-in, dan harga repair pertama diluluskan melalui link WhatsApp (§7.4).

**Gred part & jaminan (keputusan owner 8 Dis):** untuk repair skrin, customer boleh pilih gred — **LCD OLED: jaminan 3 bulan** (markup lebih tinggi) atau **LCD Incell: jaminan 1 bulan**. Pilihan dipaparkan sebelah-menyebelah di kaunter dan dalam link kelulusan. Senarai harga menyimpan **kos part** supaya owner/manager nampak margin setiap pilihan; technician & customer tidak nampak kos/margin.

Harga dipersetujui direkod dan ditandatangan semasa check-in. **Kaunter dikunci pada harga sah**: tidak boleh caj lebih tanpa kelulusan (7.4).

### 7.3 Status & notifikasi

Status: `Diterima → Diagnosis → Menunggu kelulusan customer → Tunggu part → Sedang baiki → QC → Siap diambil → Selesai` (+ `Tidak dapat dibaiki`, `Dibatalkan`).

- Setiap perubahan status → WhatsApp automatik ke nombor utama **dan** alternatif.
- **Tunggu part:** wajib isi anggaran tarikh sampai (boleh ditarik dari rekod pesanan supplier, §7.9). Lepas tarikh → peringatan kepada technician + mesej kelewatan kepada customer.
- **Sedang baiki** tidak boleh dipilih tanpa gambar SEBELUM; **Siap diambil** tidak boleh dipilih tanpa **3 gambar SELEPAS**.
- Customer boleh semak status bila-bila masa melalui link tiket (termasuk hari Jumaat). WhatsApp auto-reply boleh balas status walaupun kedai tutup.

### 7.4 Kerosakan tambahan (sebut harga tambahan)

1. Technician snap gambar / video ±10 saat, pilih penerangan siap (templat: Bateri kembung, Connector cas rosak, Kesan air pada board, …), masukkan harga tambahan. Sistem kira jumlah baru.
2. Jika tambahan ≤ had yang customer benarkan → auto-lulus, customer dimaklumkan.
3. Jika tidak → WhatsApp ke nombor utama + alternatif dengan link `…/q/<tiket>` (tiada apps diperlukan). Halaman: gambar/video, penerangan, harga lama → baru, butang **SETUJU**, **TOLAK — teruskan kerja asal sahaja**, **Nak bercakap dengan technician**.
4. Kelulusan direkod: nombor yang meluluskan, tarikh & masa.
5. Tiada jawapan 24 jam → peringatan automatik; tiket kekal `Menunggu kelulusan customer` (kelihatan dalam senarai tertunggak).

### 7.5 Caj diagnosis

- Customer baru (nombor tak pernah wujud): **RM20**. Customer lama: **RM10**.
- Jika ada repair diteruskan → caj diagnosis **dikecualikan** (diserap dalam harga repair).
- Jika customer tolak / tak boleh dibaiki → bayar caj diagnosis sahaja, ambil fon.
- Dipaparkan semasa check-in sebelum tandatangan.
- **[Panggilan Claude]** Claim waranti tiada caj diagnosis.

### 7.6 Pickup & bayaran (POS)

- Semua caj (repair, aksesori, caj diagnosis, deposit) berlaku dalam **POS Byfix**.
- Cara bayaran Fasa 1: tunai, kad (terminal), DuitNow QR / FPX (melalui gateway, calon: **HitPay** — sudah berintegrasi dengan Bukku). **[Panggilan Claude]** gateway muktamad dipilih oleh builder + owner.
- Customer yang tidak memberi password: **ujian fungsi dibuat di depan customer semasa pickup**.
- Selepas bayaran: invois + kad waranti digital dihantar ke WhatsApp customer; **link Google review + borang feedback dihantar automatik**.
- Password dipadam automatik sebaik tiket `Selesai`.
- **Tutup kaunter harian:** jumlah tunai vs online vs sistem.

### 7.7 Claim waranti

- Claim dibuka dari tiket asal (cari ikut nombor telefon / IMEI / nombor tiket). Sistem tunjuk: waranti sah? part sama? kiraan claim sebelum ini, gambar sebelum/selepas asal.
- **Peraturan kiraan (ikut tiket asal):**
  - Claim 1 → technician putuskan (biasanya repair/tukar part semula).
  - Claim 2 → customer diberi **pilihan** (WhatsApp link / di kaunter): **Return & Refund** atau **Claim kali terakhir**. Pilihan direkod dengan masa.
  - Selepas claim terakhir → **hanya Return & Refund**. **[Panggilan Claude]** — anggapan, owner belum sahkan secara jelas.
- Keputusan oleh **technician** untuk semua jumlah (tiada kelulusan owner). Wajib: keputusan (Repair semula / Tukar part / Refund / Baucar / Tolak) + sebab + gambar bukti.
- **Claim untuk repair lama (sebelum sistem):** **[Panggilan Claude]** tiada import borang kertas secara pukal; staf boleh buka "tiket lama" ringkas (tarikh repair, kerja, tempoh jaminan, gambar borang kertas jika ada) dan claim dikira dari situ.
- Amaran: customer yang sama claim >2 kali; part/supplier yang sama kerap rosak.
- Refund → nota kredit di Bukku secara automatik.

### 7.8 Ambil & hantar percuma (untuk claim)

- Customer pilih slot + alamat.
- Status: `Menunggu pickup → Dalam perjalanan → Diterima di kedai → (repair) → Dihantar semula → Selesai`.
- Technician pilih kaedah setiap kali: **Lalamove**, **GrabCar**, atau **technician sendiri**.
  - Lalamove/Grab: tempah dalam apps masing-masing, tampal link tracking + kos ke tiket; link dihantar ke customer.
  - Technician sendiri: masuk senarai "Pickup/Hantar hari ni"; butang "Dah ambil" / "Dah hantar".
- Kos penghantaran direkod untuk laporan kos claim.

### 7.9 Stok part & pesanan supplier

- Part dipakai dalam tiket → stok ditolak automatik.
- Amaran stok rendah.
- Rekod pesanan supplier: tarikh order, anggaran sampai, supplier. Digunakan oleh status `Tunggu part`.

### 7.10 Privasi

- Sistem tanya "Repair ini perlukan password?" — default **tidak** untuk skrin, bateri, port cas.
- Samsung: paparkan langkah **Maintenance Mode**.
- Customer boleh enggan memberi password → ujian di depan customer semasa pickup.
- Password disimpan tersulit; hanya technician yang ditugaskan boleh lihat, hanya semasa `Diagnosis` dan `Sedang baiki` **[Panggilan Claude]** (sesetengah diagnosis perlukan fon dibuka); setiap paparan direkod (siapa, bila); dipadam automatik selepas `Selesai`.
- Ujian selepas repair ikut checklist (sentuhan, kamera, panggilan, cas, speaker, Face ID) — bukan bebas.
- Gambar hanya badan fon / skrin terkunci / skrin ujian.
- T&C: "Byfix tidak akan membuka aplikasi, gambar atau mesej peribadi anda." Setiap technician tandatangan ikrar privasi dalam sistem.
- PDPA: akses ikut peranan; **[Panggilan Claude]** gambar dipadam selepas tempoh waranti tamat.
- Jika ada CCTV meja kerja, tiket merekod masa supaya rakaman mudah dicari.

### 7.11 Aduan (Fasa 1: direkod staf)

- Terikat pada tiket asal (gambar sebelum/selepas sebagai bukti).
- Kategori: kualiti repair, lambat, harga, layanan, claim waranti.
- Status `Baru → Disiasat → Selesai`, had masa balas (cadangan 24 jam).
- Penyelesaian direkod: repair semula, refund, baucar, tiada tindakan.

### 7.12 CRM asas

- Profil ikut nombor telefon: semua peranti, sejarah repair, claim, aduan, jumlah belanja, sumber customer.
- Tag (VIP, korporat, pernah komplen, dll.) — kelihatan kepada technician semasa check-in.
- Carian pantas: nombor telefon / IMEI / nombor tiket.

### 7.13 Laporan owner

- Sumber customer (FB/IG/TT/…), jualan harian, claim & refund (siapa putuskan, RM, sebab), kos penghantaran claim, tiket tertunggak (menunggu kelulusan, tunggu part lewat), KPI technician (tiket siap, purata masa, kadar claim), aduan bulanan.

### 7.14 PDPA (Akta Perlindungan Data Peribadi 2010, dipinda 2024)

Byfix ialah *pengguna data* (data user). Sistem mesti menyokong:

- **Notis privasi dwibahasa (BM + English)** dipaparkan semasa check-in — wajib di bawah prinsip Notis & Pilihan. Kandungan: data apa dikumpul, tujuan (repair, waranti, notifikasi, akaun), siapa menerima (Meta/WhatsApp, penyedia hosting & storan, sistem akaun), tempoh simpanan, cara minta akses/pembetulan, pegawai yang dihubungi.
- **Persetujuan berasingan:** (1) wajib — pemprosesan untuk servis; (2) pilihan — promosi/pemasaran WhatsApp (diperlukan untuk broadcast Fasa 2). Versi notis + masa persetujuan direkod. Customer boleh tarik balik persetujuan pemasaran bila-bila masa (balas "STOP" atau melalui staf).
- **Hak akses, pembetulan & mudah alih data:** staf boleh mengeksport semua data seorang customer (PDF + JSON) dan membetulkan profil; permintaan direkod dengan tarikh.
- **Keselamatan:** akses ikut peranan, password peranti tersulit, log audit (siapa lihat profil, eksport, password), sesi staf tamat selepas tidak aktif, HTTPS, sandaran pangkalan data tersulit.
- **Simpanan (retention):** password dipadam selepas Selesai; gambar & tandatangan dipadam selepas tempoh waranti; **[Panggilan Claude]** maklumat peribadi customer yang tidak aktif 3 tahun dianonimkan (nama, alamat, email, nombor dibuang) — rekod kewangan kekal untuk akaun/cukai.
- **Pemberitahuan pelanggaran data:** log insiden dalam sistem + senarai semak: maklumkan Pesuruhjaya PDP dalam **72 jam**, dan customer terjejas dalam **7 hari** selepas itu, jika memenuhi syarat "kemudaratan ketara" atau "skala ketara".
- **Pegawai Perlindungan Data (DPO):** **[Panggilan Claude]** owner dilantik sebagai DPO; nama & email dipaparkan dalam notis privasi. (Ambang wajib DPO tidak disahkan — semak Garis Panduan DPO Pesuruhjaya.)
- **Pemproses data:** senarai pihak ketiga (Meta/WhatsApp, hosting, storan gambar, gateway bayaran, sistem akaun) disimpan dalam dokumen pematuhan; hosting di rantau Asia Tenggara diutamakan.
- **Ikrar kerahsiaan untuk semua staf** (bukan technician sahaja); admin media sosial tidak boleh eksport data customer.

### 7.15 Tambahan dari rujukan (dipersetujui owner)

- **Ringkasan "Hari ini"** di skrin utama staf: sapaan + senarai tindakan (fon siap belum diambil, kelulusan belum dijawab, part lewat, lepas anggaran siap, inbox belum diambil), setiap satu boleh ditekan.
- **Panel tepi tiket** dengan butang pantas: WhatsApp, Panggil, Nota, Tukar status + sejarah aktiviti; penapis "Lewat".
- **Amaran & override bersebab:** amaran (pernah komplen, claim berulang, kesan air, IMEI didaftar pemilik lain, tiket aktif) perlu ditekan "Faham"; syarat gambar wajib boleh di-override oleh manager/owner sahaja dengan sebab ≥10 aksara, direkod dalam log audit. Syarat bayaran, password, ETA part dan kelulusan tidak boleh di-override.
- **Giliran + paparan TV di kedai:** nombor giliran A001…, butang "Panggil seterusnya", TV tunjuk nombor dilayan, seterusnya, dan nombor tiket siap diambil (tiada nama — PDPA).
- Ditangguh ke Fasa 2: AI assistant, peringkat lead (menggantikan suhu Panas/Suam/Sejuk — lihat §9 Lead & Iklan), follow-up berjadual H+N.

## 8. Sambungan luar

| Sistem | Peranan | Sambungan |
|---|---|---|
| **Bukku** (pelan Grow+) | Akaun, untung rugi, **e-Invois LHDN** | Setiap transaksi → invois jualan + rekod bayaran melalui API, beberapa saat selepas bayaran. Refund → nota kredit. Senarai produk/servis diselaraskan sekali di awal. Customer biasa: e-Invois gabungan bulanan (oleh Bukku). Customer syarikat: isi butiran syarikat → e-Invois individu. |
| **MySyarikat** | Gaji, cuti, HR | Byfix kira komisen & KPI technician; eksport bulanan (API tidak disahkan → CSV sebagai sandaran). |
| **WhatsApp** (Business Platform rasmi) | Notifikasi, link kelulusan, review, (Fasa 2) AI lead | Nombor **011-5894 9041** dipindahkan ke Cloud API (staf balas chat melalui Byfix); **011-5894 3548** kekal dalam apps WhatsApp Business biasa. Mesej templat untuk status utama. **[Panggilan Claude]** penyedia dipilih builder. |
| **Gateway bayaran** (calon HitPay) | FPX, kad, DuitNow QR | Bayaran online deposit/baki; Fasa 2 dalam apps. |
| **Google Business** | Review | Link review dihantar selepas pickup. |

## 9. Fasa 2–3 (arah sahaja)

- **Apps customer:** log masuk dengan nombor telefon (OTP), lihat semua tiket & waranti, bayar online, approve sebut harga, **point** (kumpul & tebus), semak harga part + upah ("dari RM X" — harga sebenar selepas diagnosis), buat aduan/claim sendiri, booking slot, follow-up automatik (waranti nak tamat, pemeriksaan bateri 12 bulan, customer lama tak datang), broadcast ikut model fon. Dibungkus jadi apps Play Store / App Store.
- **Jualan:** kedai aksesori & tempered glass (add-on semasa check-in/pickup), order part & aksesori, **drive-thru** (order → "Siap diambil" → customer tekan "Saya dah sampai" + nombor plat → staf dapat alert → serah ikut QR pickup), kiosk/QR di rak kedai.
- **Lead & Iklan (Fasa 2 — dipersetujui owner 9 Dis 2026).** Dibina di atas inbox bersama Fasa 1. Sumber utama customer Byfix: **regular & kenalan**, kemudian **TikTok**; FB ads makin kurang. Bukan pipeline quotation panjang ala CRM jualan B2B.
  1. **Peringkat lead pada perbualan inbox** (menggantikan suhu Panas/Suam/Sejuk): *Baru tanya → Dah bagi harga → Janji datang → Datang → Hilang*. "Datang" ditanda automatik bila tiket dibuat untuk nombor itu (closing sebenar, bukan tanda manual). Rekod lead: model, masalah, sumber, staf. Follow-up jika "Janji datang" tak muncul dalam H+N hari.
  2. **Atribusi iklan → jualan.** Meta Click-to-WhatsApp: simpan data `referral` (ID iklan/kempen) dari webhook pada perbualan, rantaikan perbualan → tiket → bayaran. Kos iklan ditarik dari Meta Marketing API → laporan per iklan: kos per chat, kos per lead, kos per tiket, hasil (RM) dan ROAS. TikTok: link WhatsApp dengan mesej awal berkod (cth. `Hi Byfix [TT1]`) bagi setiap video/bio; kos TikTok dimasukkan manual atau melalui TikTok API kemudian.
  3. **KPI respon staf:** masa sehingga chat diambil & dibalas pertama, kadar lead → tiket, ikut staf dan ikut hari; dipaparkan kepada owner/manager.
  4. **AI balas 24 jam (terhad):** jawab soalan harga dari senarai harga Byfix sahaja (termasuk pilihan gred OLED/Incell + jaminan), semak status tiket untuk nombor itu, hantar link check-in. Tak boleh janji harga di luar senarai, diskaun atau keputusan claim — diserahkan kepada staf dengan nota ringkas. Semua jawapan AI ditanda dalam inbox. Owner boleh matikan AI bila-bila masa. **Keputusan owner diperlukan sebelum AI dihidupkan.**
  - Tidak diambil: agihan lead ikut giliran (round-robin) — tidak perlu dengan 1 admin media sosial + manager; dinilai semula jika pasukan sales ≥ 3 orang.
  - Diperlukan daripada owner: akses akaun Meta Ads (Business Manager) untuk kos iklan; keputusan AI.
  - **Rujukan owner: Reply.la** (dianalisis 9 Dis 2026; RM49/89/129 sebulan; naik taraf Wasapbot). Disahkan: menyokong Cloud API rasmi **dan** QR WhatsApp Web (mereka sendiri akui QR "unofficial, ban risk"); menyokong **WhatsApp Coexistence** (nombor kekal dalam apps WhatsApp Business sambil API berjalan). Ciri yang ditiru untuk Fasa 2 Byfix: *AI Knowledge* (owner muat naik senarai harga/FAQ), *AI Checker* (jawapan AI disemak terhadap pengetahuan sebelum dihantar; jika tak pasti → jawapan selamat/serah staf), *AI Playground* (uji sebelum hidup), *AI Feedback* (betulkan jawapan sekali), *Human takeover*, *Auto follow-up* ditulis per customer, kanban lead yang bergerak sendiri ikut label AI, analitik (funnel, kadar closing, sumber lead, kos per lead), lead iklan Click-to-WhatsApp dijawab segera + sumber dijejak, **lapor "Closed" kepada Meta (Conversions API)** supaya iklan mengoptimum pembeli sebenar, had mesej percuma (AI hanya dalam tetingkap percuma iklan), butang/menu interaktif, AI faham gambar & nota suara, topeng nombor customer ikut peranan. Syarat Byfix: broadcast hanya templat Marketing rasmi kepada customer yang beri persetujuan pemasaran (PDPA §7.14) dengan STOP berfungsi; tiada sambungan QR tak rasmi pada 9041. Keputusan bina-sendiri vs langgan: bina dalam Byfix (AI perlu tahu status tiket, gred & harga yang tinggal dalam Byfix; satu nombor hanya boleh disambung ke satu penyedia Cloud API).
- **Referral dinaikkan ke Fasa 2** (bersama point), kerana regular & kenalan ialah sumber terbesar.
- Kemudian: Trade-in, semakan IMEI, tempahan Lalamove API.

## 10. Diserahkan kepada builder

- Stack teknologi web app/PWA, pangkalan data, hosting (pilih yang mudah diselenggara oleh owner bersama Claude).
- Penyedia WhatsApp Business Platform dan gateway bayaran (cadangan HitPay).
- Struktur data, reka bentuk skrin dalam tema merah/putih/hitam, mengikut aliran di atas.
- Guna semula komponen/idea dari Baiki POS jika sesuai.

## 10a. Go-live berperingkat **[Panggilan Claude]**

Fasa 1 dilancarkan dalam kepingan supaya borang kertas boleh dihentikan awal:
1. Check-in, tiket, gambar wajib, status + notifikasi, kelulusan tambahan, caj diagnosis, privasi, CRM asas.
2. POS + sambungan Bukku + tutup kaunter.
3. Claim, pickup/hantar, aduan, stok & pesanan supplier, laporan owner, komisen.

## 11. Perkara tertunggak

- T&C / muka belakang borang (polisi fon tak dituntut, syarat waranti) — owner akan hantar.
- Pengesahan: selepas "Claim kali terakhir" hanya refund.
- **Sistem akaun:** Bukku atau Kirawan.my (sistem pihak ketiga, owner bercadang tukar). Syarat wajib: API untuk terima jualan + e-Invois LHDN (MyInvois). Jika Kirawan tidak memenuhi, kekal Bukku. Senarai harga kini dalam Niagawan → export CSV → import ke Byfix (Byfix jadi sumber utama harga).
- Jawapan owner tertunggak: pelan/akauntan sistem akaun, peraturan komisen, akaun payment gateway.
