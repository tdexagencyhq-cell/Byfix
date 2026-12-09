# Panduan pasang (deploy) Byfix - untuk pemilik

Panduan ini untuk memasang sistem Byfix di pelayan sebenar. Semua arahan dijalankan dari folder projek. Jangan simpan fail `.env` dalam Git.

## 1. Keperluan

- Node.js 20 atau lebih baharu
- Pangkalan data PostgreSQL 16
- Storan objek serasi S3 (contoh: Cloudflare R2, AWS S3, Wasabi) untuk gambar peranti
- Domain dengan HTTPS (wajib untuk webhook Meta dan kamera tablet)
- Akaun Meta Business dengan WhatsApp Cloud API

## 2. Pembolehubah persekitaran (`.env`)

Salin `.env.example` kepada `.env` lalu isi semua nilai di bawah.

| Pembolehubah | Apa itu | Cara dapat |
|---|---|---|
| `DATABASE_URL` | Alamat PostgreSQL. Contoh `postgresql://user:kata@host:5432/byfix` | Daripada hos pangkalan data anda |
| `SESSION_SECRET` | Kunci menandatangani sesi log masuk dan pautan gambar. Sekurang-kurangnya 32 aksara. **Jangan tukar selepas live** (semua staf akan log keluar dan pautan gambar lama tamat) | `openssl rand -base64 32` |
| `VAULT_KEY` | Kunci 32-bait (base64) untuk mengunci password peranti pelanggan. **Jika hilang, password yang tersimpan tidak boleh dibuka.** Simpan salinan di tempat selamat, berasingan daripada pelayan | `openssl rand -base64 32` |
| `S3_ENDPOINT` | Alamat storan S3. Kosongkan untuk AWS S3; isi untuk R2/Wasabi | Dashboard storan anda |
| `S3_BUCKET` | Nama bucket. Jika kosong, gambar disimpan pada cakera tempatan (hanya untuk ujian, jangan guna di produksi) | Dashboard storan anda |
| `S3_ACCESS_KEY` | Access key bucket | Dashboard storan anda |
| `S3_SECRET_KEY` | Secret key bucket | Dashboard storan anda |
| `S3_REGION` | Pilihan. Lalai `auto` (sesuai R2). Untuk AWS isi contoh `ap-southeast-1` | Dashboard storan anda |
| `WA_PHONE_NUMBER_ID` | ID nombor telefon WhatsApp Cloud API | Meta > WhatsApp > API Setup |
| `WA_TOKEN` | Token akses kekal (System User token) untuk menghantar mesej | Meta Business Settings > System users |
| `WA_VERIFY_TOKEN` | Kata sulit yang anda reka sendiri; Meta menghantarnya semasa mengesahkan webhook | `openssl rand -hex 24` |
| `WA_APP_SECRET` | App Secret aplikasi Meta; digunakan untuk mengesahkan setiap mesej webhook benar-benar daripada Meta | Meta > App settings > Basic > App secret |
| `PUBLIC_BASE_URL` | Alamat awam sistem, tanpa `/` di hujung, contoh `https://sistem.byfix.my`. Digunakan untuk pautan dalam WhatsApp | Domain anda |
| `GOOGLE_REVIEW_URL` | **Wajib.** Pautan ulasan Google Business; dihantar dalam mesej Selesai. Jika kosong, pelayan produksi **enggan bermula** (Meta menolak parameter kosong); jika dibuang selepas bermula, mesej Selesai ditanda gagal (merah pada tiket) dan boleh "Hantar semula" selepas ditetapkan | Google Business Profile > Get more reviews |
| `SEED_OWNER_PASSWORD` | Kata laluan awal akaun `owner`. Hanya diperlukan semasa seed | Reka kata laluan panjang; tukar selepas log masuk pertama |
| `JOBS_SECRET` | Kata laluan untuk memanggil `/api/jobs` oleh cron. Jika kosong, semua panggilan ditolak | `openssl rand -hex 32` |
| `TV_TOKEN` | Token peranti TV kedai. **Sekurang-kurangnya 24 aksara**; jika lebih pendek atau kosong, `/tv` ditutup (404) | `openssl rand -hex 32` |

Pembolehubah `E2E` hanya untuk ujian; **jangan** tetapkan di produksi.

## 3. Pasang, migrasi dan seed

```
npm ci
npx prisma migrate deploy
npm run build
```

Cipta akaun pemilik (nama pengguna `owner`) menggunakan `SEED_OWNER_PASSWORD`:

```
NODE_ENV=production SEED_OWNER_PASSWORD='kata-laluan-panjang-anda' npx prisma db seed
```

Seed memerlukan pakej dev (`tsx`), jadi jalankannya sebelum `npm prune --omit=dev` jika anda memangkas. Menjalankan seed semula hanya menetapkan semula kata laluan `owner`. `NODE_ENV=production` memastikan tiada data harga contoh dimasukkan; muat naik senarai harga melalui menu Harga.

Mulakan pelayan:

```
npm run start
```

Letakkan di belakang proxy HTTPS (Caddy, Nginx) dan jalankan dengan pengurus proses (systemd atau pm2) supaya hidup semula sendiri.

Log masuk sebagai `owner`, terima ikrar kerahsiaan, kemudian tambah staf di menu Staf (OWNER, MANAGER, TECHNICIAN, COUNTER, SOCIAL_ADMIN).

## 4. Kerja berjadual (cron) setiap 15 minit

`/api/jobs` menghantar peringatan sebut harga, amaran part lewat, dan membersihkan gambar serta draf lama. Tambah pada crontab pelayan (`crontab -e`):

```
*/15 * * * * curl -fsS -X POST -H "Authorization: Bearer $JOBS_SECRET" https://sistem.byfix.my/api/jobs >/dev/null
```

Gantikan `$JOBS_SECRET` dengan nilai sebenar (cron tidak membaca `.env` secara automatik) dan alamat dengan domain anda. Jawapan `401` bermaksud `JOBS_SECRET` salah atau kosong. Larian bertindih dihalang secara automatik.

## 5. Webhook WhatsApp (Meta)

1. Di Meta for Developers > aplikasi anda > WhatsApp > Configuration > Webhook.
2. **Callback URL**: `https://sistem.byfix.my/api/whatsapp/webhook`
3. **Verify token**: sama dengan `WA_VERIFY_TOKEN` dalam `.env`.
4. Tekan Verify and save, kemudian langgan (subscribe) medan `messages`.
5. Pastikan `WA_APP_SECRET` betul; mesej webhook tanpa tandatangan yang sah ditolak.

Mesej masuk pelanggan akan muncul di menu Inbox. Pelanggan yang membalas STOP / BERHENTI / UNSUBSCRIBE ditarik balik persetujuan pemasarannya.

Hantar semua templat dalam `docs/WHATSAPP-TEMPLATES.md` kepada Meta untuk kelulusan **sebelum** go-live (biasanya mengambil masa beberapa jam hingga 2 hari). Tanpa templat yang diluluskan, notifikasi akan berstatus GAGAL dan boleh dihantar semula dari tiket.

## 6. Pindahkan nombor 011-5894 9041 ke Cloud API

**AMARAN: selepas nombor didaftarkan pada WhatsApp Cloud API, ia keluar daripada aplikasi WhatsApp Business di telefon. Anda tidak boleh lagi membalas dari aplikasi itu; semua balasan dibuat melalui menu Inbox dalam sistem ini.** Sejarah sembang lama tidak dipindahkan secara automatik.

**Semak "coexistence" dahulu.** Sebelum menyentuh nombor 011-5894 9041, tanya Meta atau Business Solution Provider (BSP) anda secara bertulis sama ada ciri "coexistence" (nombor yang sama digunakan serentak dalam aplikasi WhatsApp Business dan Cloud API) tersedia untuk nombor Malaysia anda.

- **Jika tersedia**: nombor boleh kekal dalam aplikasi WhatsApp Business sambil disambungkan ke Cloud API. Ikut langkah pendaftaran coexistence daripada Meta/BSP, bukan langkah di bawah.
- **Jika tidak tersedia**: nombor akan keluar daripada aplikasi selepas berpindah, jadi sandaran sembang (langkah 1 di bawah) **mesti** dibuat dahulu.

**AMARAN: jangan sekali-kali guna automasi WhatsApp tidak rasmi (WhatsApp Web / imbas QR, contohnya perpustakaan atau perkhidmatan "WhatsApp API" pihak ketiga) pada nombor 9041.** Ia melanggar terma WhatsApp dan nombor kedai boleh disekat (ban) secara kekal, termasuk akses kepada semua pelanggan sedia ada. Gunakan Cloud API rasmi Meta sahaja.

Sebelum berpindah:

1. Sandarkan sembang. Di aplikasi WhatsApp Business: Tetapan > Sembang > Sandaran sembang > Sandarkan (Google Drive). Eksport juga sembang penting (Eksport sembang) dan simpan salinan di komputer.
2. Catat pelanggan yang masih ada repair terbuka supaya anda boleh mesej mereka selepas berpindah.
3. Padam akaun WhatsApp Business bagi nombor itu (atau nyahpasang aplikasi selepas sandaran) dan matikan pengesahan dua langkah (PIN) pada nombor itu.
4. Di Meta > WhatsApp > API Setup > Add phone number, daftarkan 011-5894 9041, sahkan melalui SMS/panggilan.
5. Salin `Phone number ID` ke `WA_PHONE_NUMBER_ID`, mulakan semula aplikasi, dan hantar satu tiket ujian untuk memastikan `byfix_diterima` sampai.

Jika mahu menguji dahulu, gunakan nombor ujian Meta, bukan nombor kedai.

## 7. QR `/daftar` untuk kaunter

Pelanggan mendaftar sendiri di `https://sistem.byfix.my/daftar` (tiada log masuk).

1. Jana kod QR untuk alamat itu (contoh dengan `qrencode`: `qrencode -o daftar.png -s 12 https://sistem.byfix.my/daftar`, atau mana-mana penjana QR percuma).
2. Cetak saiz A5 atau lebih besar, letak dalam pemegang di kaunter dengan tulisan "Imbas untuk daftar repair".
3. Buka alamat yang sama pada tablet kiosk. Skrin akan dikosongkan sendiri selepas 2 minit tidak aktif dan 10 saat selepas hantar, supaya data pelanggan tidak kekal di skrin.

## 8. Skrin TV kedai

1. Jana `TV_TOKEN` (`openssl rand -hex 32`), letak dalam `.env`, mulakan semula aplikasi.
2. Pada pelayar TV, buka `https://sistem.byfix.my/tv?k=<TV_TOKEN>` dan jadikan halaman utama. Tanpa token yang betul halaman memberi 404.
3. Ketik skrin sekali untuk mengaktifkan bunyi panggilan giliran (peraturan pelayar).
4. Kaunter memanggil nombor di menu Giliran (`/kaunter/giliran`); TV dikemas kini dalam beberapa saat.
5. Jangan kongsi URL TV di tempat awam. Jika bocor, tukar `TV_TOKEN` dan kemas kini TV.

## 9. Storan S3 untuk gambar

- Buat bucket **peribadi** (jangan aktifkan akses awam). Aplikasi mengeluarkan pautan bertandatangan sementara.
- Cipta kunci akses yang hanya boleh baca/tulis bucket itu.
- Pilih rantau Asia Tenggara (Singapura) jika boleh, untuk kelajuan dan PDPA.
- Gambar dipadam secara automatik oleh kerja berjadual selepas waranti tamat (atau 30 hari selepas bayaran jika tiada waranti).
- Tetapkan `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` (dan `S3_REGION` jika perlu), kemudian ambil satu tiket ujian dengan 3 gambar untuk memastikan muat naik berfungsi.

## 10. Sandaran Postgres (wajib disulitkan)

Sandaran mengandungi data peribadi pelanggan (PDPA), jadi **setiap fail sandaran mesti disulitkan sebelum ditulis ke cakera**. Jangan simpan fail `pg_dump` yang tidak disulitkan di mana-mana.

1. Pemilik menjana pasangan kunci [age](https://age-encryption.org) **di komputer sendiri** (bukan di pelayan):

   ```
   age-keygen -o byfix-sandaran.key
   ```

   Fail `byfix-sandaran.key` (kunci rahsia) disimpan **luar talian** oleh pemilik sahaja (contoh: pemacu USB dalam peti besi, dan satu salinan kertas). Hanya kunci awam (`age1...`, baris "public key") diletakkan di pelayan.

2. Cron harian di pelayan menyulitkan terus semasa sandaran (tiada fail mentah):

   ```
   0 3 * * * pg_dump -Fc "$DATABASE_URL" | age -r age1KUNCIAWAMANDA -o /sandaran/byfix-$(date +\%F).dump.age && find /sandaran -name 'byfix-*.dump.age' -mtime +14 -delete
   ```

   Alternatif GPG: `pg_dump -Fc "$DATABASE_URL" | gpg --encrypt --recipient sandaran@byfix.my -o /sandaran/byfix-$(date +\%F).dump.gpg` (kunci rahsia GPG juga disimpan luar talian oleh pemilik).

3. Salin fail `.age` ke lokasi lain (bucket berasingan atau komputer pemilik); sandaran di pelayan yang sama tidak melindungi jika pelayan rosak.

4. **Uji pemulihan setiap bulan** di komputer pemilik atau pelayan ujian, menggunakan kunci luar talian:

   ```
   age -d -i byfix-sandaran.key byfix-2026-12-01.dump.age | pg_restore -d byfix_ujian
   ```

   Catat tarikh ujian. Jika gagal, betulkan sebelum sandaran seterusnya.

- Jika hos pangkalan data yang diurus menyediakan sandaran harian, pastikan sandaran itu disulitkan semasa disimpan (encryption at rest) dan tetap jalankan sandaran `age` di atas sebagai salinan berasingan.
- Simpan `VAULT_KEY` dan `SESSION_SECRET` secara berasingan daripada sandaran; tanpa `VAULT_KEY`, password peranti dalam sandaran tidak boleh dibuka.
- Log audit patut disimpan 7 tahun (lihat `docs/PDPA.md`).

## 11. Senarai semak sebelum go-live

- [ ] `.env` lengkap, `TV_TOKEN` sekurang-kurangnya 24 aksara, `GOOGLE_REVIEW_URL` ditetapkan (wajib; tanpanya `npm run start` keluar dengan ralat)
- [ ] `prisma migrate deploy` dan seed berjaya; log masuk `owner` dan tukar kata laluan (pautan "Tukar kata laluan" di bar atas, sekurang-kurangnya 10 aksara)
- [ ] Cron `/api/jobs` berjalan (semak dengan curl, mesti dapat 200)
- [ ] Webhook Meta disahkan; semua templat diluluskan
- [ ] Tiket ujian: gambar dimuat naik, WhatsApp `byfix_diterima` sampai
- [ ] QR `/daftar` dicetak, TV berfungsi
- [ ] Sandaran Postgres **disulitkan** (age/gpg) berjalan, kunci rahsia disimpan luar talian oleh pemilik, dan pemulihan diuji (ulang setiap bulan)

### Kata laluan staf

- Setiap staf boleh menukar kata laluan sendiri melalui "Tukar kata laluan" (perlu kata laluan semasa, sekurang-kurangnya 10 aksara). Sesi lain akaun itu dilog keluar.
- Jika staf terlupa kata laluan, pemilik buka menu **Staf** dan tekan "Set semula kata laluan". Kata laluan sementara dipaparkan **sekali sahaja**; berikan secara bersemuka. Staf wajib menukarnya semasa log masuk seterusnya.
- Staf yang dinyahaktif boleh diaktifkan semula oleh pemilik ("Aktifkan semula"). Semua tindakan ini dicatat dalam log audit.

## 12. Perkara yang pemilik masih perlu putuskan atau bekalkan

- **E-mel DPO** (Pegawai Perlindungan Data) untuk notis privasi; gantikan TODO dalam `src/content/notis-privasi.ts` dan `docs/PDPA.md`.
- **Klausa terma & syarat (T&C)** kedai yang muktamad; teks semasa ialah draf.
- **CSV harga Niagawan** untuk dimuat naik ke menu Harga.
- **Pilihan perakaunan**: Bukku atau Kirawan (Peringkat 2/3).
- **Peraturan komisen** untuk technician dan kaunter.
- **Gateway bayaran** (contoh HitPay); buat masa ini bayaran dan deposit direkod secara manual.
- **Pengesahan perniagaan Meta** (Meta business verification) supaya had mesej dinaikkan dan nama kedai dipaparkan.
- **`GOOGLE_REVIEW_URL`** pautan ulasan Google untuk mesej Selesai.
