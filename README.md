# AniWaves — Extension / Plugin SkyStream

Plugin **SkyStream (Sky Gen 2)** untuk [aniwaves.tv](https://aniwaves.tv/home). Plugin ini melakukan scraping halaman situs dan menyediakan katalog, pencarian, daftar episode, serta tautan streaming di dalam aplikasi SkyStream.

## Isi repository

```
skystream-aniwaves/
├── repo.json                  # indeks repository (dipakai "Add Source" di SkyStream)
├── package.json               # dependensi build (skystream-extractors)
├── .github/workflows/build.yml# auto build & deploy via GitHub Actions
├── dist/
│   ├── plugins.json           # katalog plugin hasil deploy
│   └── com.skystream.aniwaves.provider.sky  # plugin siap pakai (zip)
└── aniwaves/
    ├── plugin.json            # manifest plugin (baseUrl, nama, versi, dll.)
    └── plugin.js              # seluruh logika scraper
```

File `.sky` di `dist/` sudah jadi hasil build. Kalau aplikasi mendukung import
file langsung, file itulah yang dipilih; kalau tidak, ikuti cara pasang lewat
repository di bawah.

Fitur yang diimplementasikan:

| Fungsi | Keterangan |
| --- | --- |
| `getHome` | Trending (hero carousel), Latest Episode, New Release, New Added, Just Completed, Top Anime |
| `search` | Pencarian + pagination lewat `/filter?keyword=...&page=...` (fallback AJAX) |
| `load` | Detail anime: judul, poster, banner, sinopsis, tahun, genre, status, skor, episode, rekomendasi |
| `loadStreams` | Resolusi server sub/dub/ssub → tautan M3U8/MP4 (VhsCDN/Megacloud + extractor bawaan SkyStream) |

## Cara pasang di SkyStream

### Opsi A — lewat repository (direkomendasikan)

1. Upload folder ini ke GitHub (mis. `github.com/<user>/skystream-aniwaves`).
2. Nama repo sengaja dibuat acak agar URL tidak mudah ditebak. Jangan bagikan URL `repo.json` ke orang lain kalau plugin ini hanya untuk kamu sendiri. Kalau kamu fork repo ini, ganti `cheepmenow/sky-anw-a8b1fd3790a9` di `repo.json` dan `package.json` dengan username & nama repo kamu.
3. GitHub Actions akan otomatis membuat `dist/plugins.json` dan `dist/com.skystream.aniwaves.provider.sky`.
   Atau jalankan manual:

   ```bash
   npm install -g skystream-cli
   skystream deploy -u https://raw.githubusercontent.com/<user>/<repo>/main/
   ```

   Lalu commit & push folder `dist/`.
4. Di SkyStream: **Extensions → Add Source**, masukkan:

   ```
   https://raw.githubusercontent.com/<user>/<repo>/main/repo.json
   ```

5. Pilih plugin **AniWaves** lalu install/aktifkan.

### Opsi B — langsung dari file JS

Kalau SkyStream menyediakan menu *Add custom `.js` plugin*, host file
`aniwaves/plugin.js` (GitHub/Gist) lalu tempel URL raw-nya.

## Uji lokal

```bash
npm install -g skystream-cli
cd aniwaves
skystream test -f getHome
skystream test -f search -q "Tank Chair"
skystream test -f load -q "https://aniwaves.tv/watch/tank-chair-82779"
skystream test -f loadStreams -q "https://aniwaves.tv/watch/82779/ep-1"
```

> Perlu dicatat: ketersediaan server streaming sepenuhnya bergantung pada situs
> sumber. Jika sebuah server mati atau berubah format, server lain biasanya tetap
> bisa dipakai. Plugin ini tidak menyimpan/Menyediakan file video apa pun.

## Catatan

- Semua URL dibangun dari `manifest.baseUrl`, jadi alamat domain bisa diganti dari
  pengaturan plugin tanpa mengubah kode.
- Gunakan hanya untuk kepentingan pribadi dan patuhi hukum/aturan di wilayah kamu.
