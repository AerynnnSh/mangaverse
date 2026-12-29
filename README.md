# Mangaverse · Fase 3

Aplikasi baca manga, manhwa, dan manhua berbahasa Inggris. Antarmuka memakai bahasa Inggris. Data berasal dari MangaDex dengan rating `safe` dan `suggestive`. Katalog, reader, bookmark dan riwayat lokal tetap berfungsi tanpa akun, berkas `.env` atau database. Sinkronisasi progres ke MyAnimeList (MAL) bersifat opsional.

Browser memuat cover dan halaman chapter melalui proxy gambar di server Next.js sesuai [panduan MangaDex](https://api.mangadex.org/docs/2-limitations/index.html). Ketersediaan chapter bergantung pada rilis Inggris yang masih dihosting MangaDex. Rilis eksternal ditandai **External · Unavailable here**.

## Menjalankan di komputer sendiri

Gunakan Node.js 22.14 atau lebih baru. Pengujian lokal memakai Node.js 22.14.0 dan npm 10.9.2. Masuk ke folder yang berisi `package.json`, lalu jalankan perintah berikut.

```sh
npm install
npm run dev
```

Buka [127.0.0.1 port 3000](http://127.0.0.1:3000). Server dev memakai alamat loopback. Server membutuhkan akses HTTPS ke API, CDN cover dan MangaDex@Home. Font diambil dari paket npm lokal.

Jika log server menampilkan `UND_ERR_CONNECT_TIMEOUT`, periksa resolusi DNS pada mesin server. Aplikasi mencoba DNS sistem terlebih dahulu. Jika resolusi atau koneksi ke `api.mangadex.org` atau `uploads.mangadex.org` gagal, server dapat meminta alamat IPv4 host itu melalui DNS over HTTPS Google. Selama API memakai resolver cadangan, server juga mencari alamat host cover secara terpisah lewat resolver tersebut untuk menghindari timeout kedua. Hanya nama host yang dikirim ke resolver. Aplikasi menghormati TTL hingga 5 menit, mencoba lagi DNS sistem setelah 10 menit dan tetap memverifikasi sertifikat TLS. Respons HTTP seperti 403 dan 429 tidak memicu pergantian DNS. Pengaturan jaringan komputer tidak diubah.

### Verifikasi dan server produksi

```sh
npm test
npm run typecheck
npm run build
npm start
```

`npm test` menjalankan tes tanpa koneksi ke MangaDex, MAL atau Redis. Berkas `tests/metadata.json` hanya berisi potongan metadata respons publik untuk pengujian. Aplikasi tidak mengimpor data dari folder tes. Dengan lockfile yang disertakan, `npm ci` juga dapat digunakan untuk instalasi bersih.

## Menghubungkan MyAnimeList

Daftarkan redirect URI untuk setiap lingkungan di pengaturan aplikasi MAL yang sesuai dengan Client ID lingkungan itu. Salin persis, termasuk protokol dan port, tanpa garis miring tambahan.

```text
http://127.0.0.1:3000/api/mal/callback
https://mangaverse-rho.vercel.app/api/mal/callback
```

Jika MAL menerima alamat lokal tetapi menolak alamat produksi dengan `invalid_client`, periksa kembali URI yang tersimpan setelah formulir MAL dimuat ulang. Coba daftarkan hanya URI produksi pada aplikasi MAL untuk Vercel dan gunakan aplikasi MAL terpisah untuk lokal. Jika Client ID berubah, perbarui juga kredensial yang sesuai di lingkungan tersebut dan deploy ulang.

Saat **Connect MyAnimeList** ditekan di produksi, server memeriksa apakah MAL secara eksplisit menolak pasangan Client ID dan URI. Penolakan sebelum callback ditampilkan di Settings. Jika pemeriksaan tidak memberikan hasil pasti, browser tetap diarahkan ke MAL. Untuk kegagalan setelah callback, Settings membedakan masalah cookie, verifikasi permintaan, pertukaran kode, profil dan penyimpanan sesi. Saat melaporkan masalah, cukup bagikan teks pesan, tanpa URL callback atau isi cookie.

### Lokal

1. Buat atau buka `.env.local` di folder yang sama dengan `package.json`. Tambahkan baris dengan nama `MAL_CLIENT_ID`, tanda sama dengan, lalu Client ID aplikasi MAL.
2. Jika aplikasi MAL memiliki Client Secret, isi juga variabel server `MAL_CLIENT_SECRET` di berkas tersebut. Untuk klien publik tanpa secret, biarkan variabel ini tidak disetel. [Panduan otorisasi MAL](https://myanimelist.net/apiconfig/references/authorization) menjelaskan kedua jenis klien.
3. Jalankan ulang `npm run dev`, lalu buka [Settings lokal](http://127.0.0.1:3000/settings). Gunakan alamat IP tersebut agar callback dan cookie memakai host yang sama. Sesi lokal disimpan di memori satu proses. Hubungkan kembali setelah server dimulai ulang.

### Produksi di Vercel

1. Buka proyek Mangaverse di [Vercel](https://vercel.com/dashboard). Pada [Settings → Environment Variables](https://vercel.com/docs/environment-variables/managing-environment-variables), isi `MAL_CLIENT_ID` untuk **Production** dan `MAL_CLIENT_SECRET` hanya jika diperlukan oleh aplikasi MAL.
2. Hubungkan [Upstash Redis melalui integrasi Vercel](https://upstash.com/docs/redis/howto/vercelintegration) ke proyek untuk menyimpan sesi bersama antar-instance. Pastikan variabel `KV_REST_API_URL` dan `KV_REST_API_TOKEN` tersedia di **Production**. Gunakan URL REST HTTPS dan token baca/tulis. Jika integrasi memakai prefiks lain, petakan nilainya ke dua nama tersebut di Vercel.
3. Lakukan **Redeploy** untuk Production, lalu buka [Settings produksi](https://mangaverse-rho.vercel.app/settings). Tombol koneksi muncul di domain yang terdaftar setelah konfigurasi tersedia. Tanpa penyimpanan sesi, login produksi tetap nonaktif.

Semua variabel di atas hanya untuk server. Hindari prefiks `NEXT_PUBLIC_` dan jangan masukkan nilai kredensial ke Git. Lokal dan produksi menggunakan sesi dan Library yang terpisah.

### Penggunaan dan batas sinkronisasi

1. Pilih **Connect MyAnimeList**, masuk di situs MAL dan setujui izin. Setelah kembali ke Settings, periksa nama pengguna di **Connected as**.
2. Baca sampai ujung halaman terakhir. Di mode Double, kedua gambar pada pasangan terakhir harus sudah dimuat. Status sinkronisasi muncul di bawah gambar. Jika terjadi gangguan sementara, gunakan **Try again**.
3. Periksa jumlah chapter yang sudah dibaca di daftar manga MAL. Sinkronisasi satu arah ini hanya mengirim jumlah chapter. Judul yang cocok dapat ditambahkan ke daftar. Bookmark, nomor halaman, skor dan catatan tidak dikirim. Riwayat lama tidak diunggah sekaligus.
4. Pilih **Disconnect** di Settings untuk menghapus sesi dan token di server serta cookie di browser. Library lokal tetap tersimpan. Pemutusan ini berlaku untuk sesi browser tersebut.

Server membaca sendiri rilis Inggris yang dihosting MangaDex dan ID MAL dari metadata judul. ID, nama atau alias yang sama, format serta tahun jika keduanya tersedia harus cocok dengan [API MAL v2](https://myanimelist.net/apiconfig/references/api/v2). Nomor chapter harus bilangan bulat positif yang tidak ambigu. Jika ragu, reader menampilkan **No confirmed chapter match** tanpa mengubah daftar. Progres yang sudah sama, lebih jauh, atau berstatus selesai dilewati.

OAuth 2.0 memakai PKCE `plain` sesuai dukungan MAL, dengan verifier baru dan `state` sekali pakai selama 10 menit. Cookie `HttpOnly` hanya memuat ID acak, dibatasi ke `/api/mal` dan memakai `Secure` di produksi. Token terenkripsi di server. Sesi berlaku 28 hari sejak login atau refresh terakhir. Server memeriksa `expires_in` saat mengecek sesi atau menyinkronkan progres, mengganti pasangan token saat refresh, dan mencoba ulang sekali jika API merespons 401. Hubungkan kembali bila refresh ditolak.

## Deploy ke Vercel

1. Simpan isi folder proyek di repositori Git milikmu. Sertakan `package-lock.json` dan jangan sertakan `node_modules` atau `.next`.
2. Di Vercel, pilih **Add New → Project**, pilih repositori, lalu **Import**.
3. Arahkan **Root Directory** ke folder yang berisi `package.json`. Pilih preset **Next.js** dan Node.js **24.x**. Biarkan pengaturan build serta output mengikuti preset. Variabel lingkungan di atas hanya diperlukan untuk MAL.
4. Klik **Deploy**. Periksa log build dan uji URL preview dengan daftar cek di bawah. Pastikan status izin gambar sudah jelas sebelum membuka akses publik.

Alternatif CLI dari root proyek adalah `npx vercel` untuk preview. Panduan resmi tersedia di [Next.js on Vercel](https://vercel.com/docs/frameworks/full-stack/nextjs).

Untuk hosting sendiri, jalankan `npm ci`, `npm run build`, lalu `npm start` pada server Node.js. Server produksi memakai `0.0.0.0`. Setel `PORT` bila diperlukan. Aplikasi menggunakan server Next.js untuk metadata sehingga ekspor HTML statis saja tidak memadai. Tidak ada SDK, penyimpanan, atau fungsi yang mengharuskan Vercel.

## Keputusan desain dan arsitektur

- Halaman putih memakai aksen persik, tipografi tebal, dan tiga panel miring dari hasil Popular. Mode gelap memakai abu pekat serta persik yang lebih redup.
- Rel samping bergulir bersama Home dan menghilang pada layar kecil. Grid menampilkan empat kolom mulai 1024 px dan dua kolom di bawahnya.
- Server Components mengambil metadata. Komponen klien menangani filter, tema, penyimpanan lokal, dan navigasi reader.
- `SourceAdapter` memisahkan kontrak katalog, kreator, genre, detail, feed, dan halaman. Hanya MangaDex yang terdaftar.
- Identitas data lokal mencakup sumber dan ID judul. Server memvalidasi `malId` dari MangaDex sebelum memperbarui progres MAL.

## Peta kode

| Lokasi | Tanggung jawab |
| --- | --- |
| `src/app/page.tsx` | Hero, Featured, Continue Reading, Title index, Popular dan Latest Updates |
| `src/app/browse/` | Pencarian, pilihan kreator, filter dan pagination berbasis URL |
| `src/app/title/[source]/[id]/` | Detail, kredit, sinopsis dan daftar rilis |
| `src/app/read/[source]/[id]/[chapter]/` | Validasi chapter dan navigasi ke rilis hosted yang berdekatan |
| `src/app/api/cover/[id]/[file]/` | Validasi ID judul dan nama berkas, lalu teruskan gambar cover dari MangaDex |
| `src/app/api/pages/[source]/[id]/[chapter]/` | JSON berisi URL lokal halaman, atau gambar untuk `?page=1` dan seterusnya |
| `src/app/api/mal/[action]/`, `src/lib/mal/` | Login, callback, status, logout, penyimpanan sesi dan sinkronisasi progres |
| `src/app/library/`, `src/app/settings/` | Bookmark, riwayat, pilihan tema |
| `src/components/` | Kontrol katalog, kartu, daftar chapter, reader, preferensi dan navigasi |
| `src/lib/model.ts`, `src/lib/query.ts` | Tipe bersama, kontrak adapter, navigasi dan validasi query |
| `src/lib/sources/` | Registri dan adapter MangaDex, validasi Zod di `decode.ts`, cache dan batas permintaan di `http.ts`, koneksi di `transport.ts`, validasi dan streaming gambar di `images.ts` |
| `src/lib/library/store.ts` | Aturan bookmark, progres per chapter, dan antarmuka sinkronisasi |
| `src/lib/reader.ts` | Mode baca dan rentang halaman untuk navigasi Single, Double dan Webtoon |
| `src/app/globals.css` | Tailwind CSS, token warna, tata letak responsif dan gaya reader |
| `tests/` | Tes regresi dengan Node test runner dan tsx |

## Endpoint MangaDex

Kontrak diperiksa terhadap [OpenAPI MangaDex 5.13.1](https://api.mangadex.org/docs/static/api.yaml). Semua endpoint pada tabel menggunakan `GET` di `https://api.mangadex.org`.

| Endpoint | Fungsi dan parameter utama |
| --- | --- |
| `/manga` | Katalog memakai `availableTranslatedLanguage[]=en`, `contentRating[]`, `originalLanguage[]`, `includes[]=cover_art`, `includes[]=author`, `includes[]=artist`, `limit`, `offset`. Pencarian memakai `title` atau `authorOrArtist`. Genre memakai `includedTags[]` dengan mode `AND`. Popular diurutkan menurut `order[followedCount]=desc`. Pengayaan Latest memakai `ids[]` dalam satu batch. |
| `/author` | Pencarian kreator lewat `name` dengan batas 100 hasil. Setelah nama dipilih, ID-nya dipakai di `authorOrArtist`. |
| `/manga/tag` | Chip berasal dari tag dengan `attributes.group` bernilai `genre`. |
| `/manga/{id}` | Metadata detail beserta relasi cover, author dan artist. Rating dan bahasa asli diperiksa lagi sebelum ditampilkan. |
| `/chapter` | Latest memakai `translatedLanguage[]=en`, `contentRating[]`, `originalLanguage[]`, `order[publishAt]=desc`, `includeExternalUrl=0`, `includeEmptyPages=0`, `includeUnavailable=0`, `includeFutureUpdates=0`, `includeFuturePublishAt=0`. |
| `/manga/{id}/feed` | Daftar Inggris memakai `translatedLanguage[]=en`, `contentRating[]`, `includeUnavailable=1`, kedua filter masa depan bernilai 0, `includes[]=scanlation_group`, urutan volume lalu chapter, hingga 500 rilis per permintaan. Rilis eksternal tetap masuk daftar. |
| `/at-home/server/{chapterId}` | `forcePort443=true`. Server membaca `baseUrl`, `chapter.hash` dan `chapter.data` untuk menyusun daftar URL. Respons route internal memakai `private, no-store`. |

### Proxy gambar

- Server menyusun URL cover di `https://uploads.mangadex.org/covers/{mangaId}/{fileName}.{ukuran}.jpg`. Grid memakai ukuran 256, panel utama Home dan Detail memakai 512. Browser memprioritaskan empat cover pertama di Browse dan Library.
- Cover disimpan di cache browser selama 1 hari dan cache bersama hingga 7 hari. Setiap proses server juga menyimpan cover hingga 512 KiB dengan ukuran terverifikasi selama maksimal 1 jam. Batas cache ini 16 MiB atau 256 gambar, mana yang tercapai lebih dahulu.
- Untuk halaman chapter, server memvalidasi judul, bahasa, rating, relasi chapter dan status hosted. Nomor halaman merujuk ke daftar dari MangaDex@Home. Server menyusun `{baseUrl}/data/{hash}/{fileName}` dan meneruskan gambar secara streaming. Cache daftar di memori server dan cache gambar halaman berlaku 5 menit. URL sementara tetap di server.
- Kedua route menolak URL tujuan dari klien. Hanya HTTPS port 443 ke `uploads.mangadex.org` atau subdomain `mangadex.network` yang diizinkan untuk gambar. Server menolak redirect dan tipe respons selain JPEG, PNG, WebP, AVIF atau GIF. Proxy tidak meneruskan cookie atau Referer browser.
- Jika hanya satu rilis tampak bisa dibaca, Detail memeriksa ketersediaan halamannya sebelum menampilkan **Start reading**. Untuk judul dengan banyak rilis, pemeriksaan dilakukan saat chapter dibuka. Respons 404 dari MangaDex@Home ditampilkan sebagai **Unavailable** dan diperiksa kembali setelah cache kedaluwarsa.

## Perilaku yang perlu diketahui

- **Format** dipetakan dari bahasa asli. Manga memakai `ja`, manhwa `ko`, dan manhua `zh` atau `zh-hk`. Ini pendekatan berdasarkan bahasa, bukan verifikasi negara asal kreator. Judul Inggris diprioritaskan, lalu judul alternatif Inggris, lalu judul asli yang tersedia. Bila sinopsis Inggris kosong, halaman menandainya.
- **Title index** menampilkan total dari query API aktif. Pencarian memberi hasil judul dan pilihan kreator terpisah. Klik nama kreator untuk melihat karyanya. **All sources** saat ini hanya mencakup MangaDex. **Surprise me** memilih acak dari hasil pada halaman yang dimuat. Home menampilkan empat judul populer dari hasil pertama.
- **Latest Updates** mengurutkan chapter menurut waktu publikasi UTC, menolak rilis yang belum dapat dibaca, dan menampilkan hingga delapan entri hosted. Beberapa chapter baru dari satu judul dapat muncul. Keberadaan terjemahan Inggris di katalog tidak menjamin halaman hosted tersedia.
- **Reader** melewati chapter eksternal, tidak tersedia, tanpa gambar dan versi ganda dengan nomor serta volume yang sama ketika mencari chapter sebelumnya atau selanjutnya. Tombol hanya muncul bila ada tujuan.
- **Single** menampilkan satu halaman, **Double** menampilkan pasangan halaman, dan **Webtoon** menggulir vertikal. Di Single dan Double, ketuk sisi kiri atau kanan gambar untuk mundur atau maju. Gunakan tombol panah, penggeser atau pilihan nomor halaman di semua mode. Penggeser menampilkan pratinjau nomor selama digeser dan membuka halaman saat dilepas. Progres disimpan setelah gambar berhasil dimuat.
- **Library** menggunakan `mangaverse.library.v1` untuk bookmark dan hingga 300 chapter terakhir. Continue Reading muncul setelah ada progres dan mengambil satu chapter terbaru per judul, maksimal empat judul. `mv.theme` menyimpan tema dan `mv.mode` menyimpan mode reader. Domain, perangkat dan profil browser berbeda mempunyai data terpisah.
- **Batas API** membatasi pagination pada 10.000 entri pertama. Cache RAM per proses menyimpan metadata katalog selama 90 detik, Latest 45 detik, pengayaan judul Latest 60 detik dan genre 1 jam. Permintaan identik yang sedang berjalan digabungkan. Jeda minimal 260 ms berlaku per proses, dengan jeda khusus 1.550 ms untuk MangaDex@Home. Respons 429 atau 403 memicu jeda. Beberapa instance server tidak berbagi kuota atau cache.

## Verifikasi dan keterbatasan

| Bagian | Hasil lokal |
| --- | --- |
| TypeScript dan build produksi | Berhasil di Node.js 22.14.0. |
| Tes unit | Meliputi urutan publikasi, rating, proxy gambar, cache thumbnail, pagination, pemulihan koneksi, navigasi reader, OAuth, sesi dan pencocokan MAL. |
| Metadata langsung | Katalog populer, genre, pencarian judul dan kreator, filter, detail, feed Inggris, Latest dan metadata MangaDex@Home merespons. |
| Chromium | Home, Browse, Detail dan ketiga mode Reader diperiksa pada lebar 320, 390, 768, 1024 dan 1440 px tanpa overflow horizontal. Bookmark dan tema bertahan setelah reload. |
| Gambar | SHA-256 satu cover JPEG dan satu halaman PNG dari proxy cocok dengan respons langsung CDN. Semua 10 halaman chapter 14 BOYTOPBOYBOT dimuat di Chromium dengan verifikasi TLS aktif. |
| Progres | Single, Double, Webtoon, penggeser halaman, pindah chapter 12–14, reload, Continue Reading dan riwayat diuji memakai gambar asli. |
| Keterbatasan sumber | Pada 28 Desember 2026, feed One Piece menyebut 14 halaman untuk chapter 1191, tetapi MangaDex@Home mengembalikan HTTP 404. Pada pengujian ulang 29 Desember, route halaman masih mengembalikan 404. Rilis tersebut dan rilis eksternal tidak dapat dibaca di aplikasi. |
| Belum diuji | Trafik banyak instance, Safari, Firefox, dan perangkat fisik. Tidak ada jaminan semua judul, jaringan atau domain dapat memuat CDN. |
| MyAnimeList | Redirect ke MAL diperiksa. Login, refresh, pembaruan progres dan logout diuji dengan respons simulasi. Persetujuan, penulisan ke akun MAL asli dan akses Redis produksi memerlukan konfigurasi pemilik. |

### Cek pada domain tujuan

1. Buka Home dan periksa Featured, Popular serta Latest Updates. Permintaan cover di Network harus menuju `/api/cover/` pada origin aplikasi.
2. Cari judul, pilih kreator, ubah genre, format dan rating, lalu pindah halaman hasil.
3. Buka judul dari Latest Updates dan pastikan grup penerjemah tampil. Cek bahwa rilis eksternal diberi status unavailable.
4. Baca dua halaman, ubah mode, reload dan periksa Library serta Continue Reading. Permintaan gambar chapter harus menuju `/api/pages/…?page=N` pada origin aplikasi.
5. Ubah tema, simpan bookmark dan muat ulang halaman pada origin yang sama.

Kredit katalog dan chapter diberikan kepada [MangaDex](https://mangadex.org) serta grup penerjemah yang dicantumkan di detail dan reader. Ikuti [kebijakan penggunaan](https://api.mangadex.org/docs/index.html), termasuk ketentuan kredit, permintaan penghapusan dan larangan iklan atau layanan berbayar.
