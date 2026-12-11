# P3 — Kontrak API awal (revisi 01)
## Existing — Tahap 3A
GET /paket/:id/tahap3a-r28 -> {data: ServerDailyRow[]} (sesi_id, jenis_kode, ruas_id, tanggal, jam_mulai, data, status, versi). POST /paket/:id/tahap3a-r28; PUT /paket/:id/tahap3a-r28/:sesiId -> {data: hasil RPC}. Body existing: {expected_version,jenis_survei_kode,ruas_id,data}. Create 0, edit versi server. `data` mempertahankan semua field R28 dan identitas lokasi/objek P1. Backend route stage3a-r28.ts dan proposal P1 mengizinkan technicalData berupa string map; max string 5000, key 200, keseluruhan payload RPC 65536 byte. Frontend menambah `technicalData["p3-note:<label checklist>"]` berupa catatan <=1000 karakter, `technicalData.p3BridgeElements` berupa string JSON array, max 5000 karakter: [{id,element,damage,location,quantity,total,note,checked?}]. Tidak menambah kolom atau field top-level. `checked` berarti diperiksa, bukan valid/sah. `id` UUID stabil tiap baris. Ringkasan terbatas kapasitas API, formulir sumber lengkap tetap tersedia. Server wajib memeriksa tipe, identitas unik, ukuran, batas kewenangan, kecocokan metode, lokasi/objek, dan versi; UI bukan jaminan. Kunci identitas rekaman setelah bukti terikat, atau dukung koreksi dengan audit/relink resmi. Jangan mengarang elemen atau kode dari INVI-J.

## Existing — Tahap 3B
GET /paket/:id/tahap3b-r28 -> {data:{jadwal,periode}}; PUT /paket/:id/tahap3b-r28/jadwal; PUT /paket/:id/tahap3b-r28/periode/:periode -> {data}. Body periode {expected_version,siklus,jawaban} ; `jawaban[<jenis>:<phase>]` map string -> string. Fase consistency/internal dimiliki Penyedia, periodic14 Balai. Catatan memakai kolom sumber bila tersedia atau `note:<question.id>`; jawaban asli tidak diubah. `serverStage3Periodic.ts` sudah menyelaraskan jawaban form per periode. Server harus mengonfirmasi roundtrip catatan, tidak menganggap catatan atau upload memenuhi kelulusan. Role pemantau baca saja.

## Existing — lampiran paket
GET /paket/:id/lampiran -> {data:{lampiran:[{kunci,nama_file,mime,ukuran,sha256,diunggah_pada,milik_saya}],tautan:[{lingkup,data}]}}. POST multipart /paket/:id/lampiran (kunci,file) -> metadata. GET /paket/:id/lampiran/berkas?kunci=... -> bytes. PUT /paket/:id/lampiran-tautan {lingkup,data} -> hasil. Hanya PDF/JPG/PNG max 10 MB. Scope/kunci max 300 dan prefix numeric packageId. Frontend P3 memakai `packageId:stage3a-session-SESI-n:item:<activity|element-uuid>` untuk tautan dan `packageId:stage3a-session-SESI-n:documents:item:<target>:<uuid>` untuk berkas. Verval mengikuti scope existing `packageId::period-n:form-<docId>` + `:item:<docId>-t<table>-r<row>` (periode 1 tanpa suffix), kunci berkas `:documents:item:<target>:<uuid>`. Tautan aktif: metadata ada, item id tepat, detached bukan true, write berhasil. Jangan migrasi bukti lama tanpa identitas. Backend perlu verifikasi sesi milik paket, objek, period ownership dan role, revisi bukti setelah submit, snapshot/fingerprint resmi, kehilangan/konflik versi dan readback. Video/raw tidak didukung oleh endpoint sekarang.

## Perlu tambahan backend / integrasi
1. Hold 14 hari: existing adapter mengirim PUT periode lalu PUT sesi yang ditahan, bukan transaksi atomik; perlukan transaksi server dengan daftar sesi sah, expected versions, periode, alat/rater, alasan, case/finding dan invalidasi hilir; 409 jika konflik, 403 jika di luar role/scope. Jangan dianggap selesai bila request kedua gagal.
2. Validasi hasil dan BA: bukti per butir harus terkait snapshot keputusan dan review; metode PCI mengikuti hasil produksi. Akun lintas perangkat perlu diuji. API INVI-J, rater/alat, notifikasi/eskalasi dan backup raw/processed belum dikonfirmasi lengkap.
3. Uji penerimaan: dua sesi berbeda objek/tanggal, pergantian metode, catatan negatif, data lama tanpa metadata, upload gagal/tautan gagal/detach, role di luar paket, periode 1 vs 2, submit/review/revisi/hold, BA snapshot setelah bukti diganti. Siapkan paket multi-survei untuk integrasi, bukan pekerjaan Dira sekarang.

## Revisi 02 — scope tambahan (existing API, tanpa endpoint baru)
- Harian: kunci berkas `${paket}:stage3a-session-${sesiId}:documents:item:${targetId}:${uuid}`, lingkup tautan `${paket}:stage3a-session-${sesiId}:item:${targetId}`. Target stabil tercantum pada `p3DailyEvidence.ts`; berlaku hanya untuk jenis/metode dan butir terkait. Jangan memindah/menebak berkas lama. `activity` dan `element-${id}` tetap kompatibel. Validasi sesi milik paket, jenis/metode, status dan pemilik role di server. PDF/JPG/PNG <=10 MB; video/raw spreadsheet besar belum didukung; gunakan referensi resmi dan dokumentasikan kebutuhan Storage.
- Lendutan periode 1 `${paket}:lendutan-period:${phase}`, periode n>1 `${paket}::period-${n}:lendutan-period:${phase}` untuk `PUT /paket/:id/lampiran-tautan` dengan `{lingkup,data:{values,history}}`. `phase=internal` Penyedia, `periodic14` PIC Balai. Data lama lokal periode >1 tidak dimigrasi/dianggap sah. Server harus memvalidasi scope, role, versi, batas payload dan riwayat; penyimpanan link store sekarang belum transaksi resmi pemeriksaan.
- Lampiran Lendutan `${periodScope}:lendutan-${phase}:documents:item:${targetId}:${uuid}` dan `${periodScope}:lendutan-${phase}:item:${targetId}`. Target internal `method-results`, `coordinates`, `correction`; bersama `sample-results`, `equipment`, `sample-list`. Snapshot BA mencakup file aktif saja dari periode dan fase yang benar.
- KAK §11.1.3 dan §11.2.6: tambahkan validasi server untuk kondisi hujan/basah sebagaimana frontend; penolakan pencatatan layak tidak menghapus raw/riwayat; survei ulang beralasan tetap dapat dicatat.

## Kandidat penutupan — validasi keputusan dan hold
- Endpoint periode dan sesi existing tidak berubah. `siklus` tetap memakai iriCoefficientVariation, pciAiStandardDeviation, pciManualMaxDifferencePercent, reRatingStatus, affectedTool, heldRecordIds dan versi. `affectedTool` existing menerima nama alat atau petugas; frontend mencocokkan record.tool atau record.operator secara tepat. Server harus membatasi sesi pada jenis survei yang dipilih, periode, ruas, paket, status dan hak aktor. Gunakan ID master alat/personel dan daftar sesi resmi pada transaksi atomik yang diusulkan, jangan mengandalkan nama atau string UI sebagai otorisasi. Tidak boleh hold kosong atau sesi lain; 409 versi konflik/423 bila aturan penguncian berlaku, 403 di luar kewenangan. Tentukan kode error bersama kontrak final, tidak mengklaim endpoint baru sudah ada.
- `jawaban` map sumber tetap utuh; untuk PCI Manual consistency, persentase tabel 3 kolom 5, tabel 4–6 kolom 4 dibandingkan dengan comparator asli. Status numerik dihitung ulang server sebelum pengajuan, keputusan Sesuai dan BA. Tolak angka negatif/tidak valid dan kegagalan angka aktual. Jangan substitusi checkbox untuk hasil pengukuran. Formulir lengkap tetap berbeda dari memenuhi mutu. Sediakan jalur Temuan dan koreksi. `technicalFailures` merupakan hasil evaluasi frontend, bukan field API baru. Snapshot BA harus mengikat angka, catatan, dokumen dan versi.
- Sampling IRI bagian H min 5% vs KAK §11.10.4 maksimum 5% untuk audit Pengguna Jasa adalah pertanyaan konteks; jangan menerapkan aturan otomatis baru tanpa klarifikasi. Detail sampling seluruh metode dan persetujuan lintas role masih perlu diuji bersama.

## Konfirmasi preview
- POST `/paket/:id/lampiran` dan PUT `/paket/:id/lampiran-tautan` harus dikonfirmasi sebelum lampiran disebut tertaut. Uji format PDF/JPEG/PNG dan batas 10 MiB, respons kegagalan, retry tautan, akses unduh dan isolasi sesi.
- `/paket/:id/catatan` dan konteks existing tidak diubah; jangan buat endpoint/penulis baru akibat pengelompokan tombol.
- Periksa gate `LAMPIRAN_R28_RPC` dan status HTTP 400/403/503 pada lingkungan integrasi, tanpa membuka kredensial atau mengubah pengaman.


## Penutupan frontend P3 - 11 Desember 2026

- Revisi 01, 02, closure dan UI FINAL telah terpasang.
- UI FINAL: typecheck, 149/149 unit test dan production build lulus.
- Preview visual empat role telah dilakukan pada paket Jembatan simulasi.
- Detail kegiatan terpisah dari daftar riwayat.
- Catatan Penyedia tampil baca-saja untuk pemeriksa.
- Screenshot terakhir menunjukkan nama berkas dan status lampiran tersimpan.
- Atas keputusan Dira, tombol Catatan Direktorat dan Catatan Pengawasan Lapangan Tahap 3A kembali tampil langsung di toolbar.
- Konteks, API, hak penulis, penerima dan riwayat catatan tidak berubah.
- Pengujian API, penyimpanan lintas perangkat, transaksi hold, pengesahan BA dan paket multi-survei masih memerlukan penerimaan bersama Anin.
- Klarifikasi sampling IRI dan verifikasi seluruh ambang teknis tetap terbuka.
- Status historis paket diterima dengan prasyarat terbaru belum lengkap perlu direkonsiliasi pada P4 dan integrasi.
- Status P3: frontend handover, bukan production-ready.
- Tidak ada perubahan backend, SQL atau konfigurasi database oleh paket P3.
- P1 dan P2 tetap dipertahankan.