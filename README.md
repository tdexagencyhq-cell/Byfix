# Byfix
## Kerja berjadual

`POST /api/jobs` menghantar peringatan kuota, amaran part lewat, membersihkan foto selepas tempoh waranti dan draf lama. Panggil setiap 15 minit dari cron hos:

```
curl -X POST -H "Authorization: Bearer $JOBS_SECRET" https://<domain>/api/jobs
```

Tetapkan `JOBS_SECRET` (rentetan rawak panjang); jika kosong, titik akhir menolak semua panggilan (401).
