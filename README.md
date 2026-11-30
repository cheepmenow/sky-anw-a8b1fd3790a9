# AniWaves — Kumpulan Sumber Media

Kumpulan sumber pribadi untuk [aniwaves.tv](https://aniwaves.tv/home). Berisi katalog, pencarian, daftar episode, dan resolver tautan streaming.

Nama repository sengaja dibuat acak supaya URL tidak mudah ditebak. **Jangan bagikan URL repository ini** kalau sumber ini hanya untuk kamu sendiri.

## Isi

```
repo/
├── repo.json                  # indeks repository
├── package.json               # dependensi build
├── .github/workflows/build.yml# build otomatis via GitHub Actions
├── dist/
│   ├── plugins.json           # katalog sumber
│   └── com.aniwaves.provider.sky  # paket siap pakai (zip)
└── aniwaves/
    ├── plugin.json            # manifest sumber
    └── plugin.js              # logika pengambilan data
```

Fungsi yang tersedia:

| Fungsi | Keterangan |
| --- | --- |
| `getHome` | Trending, Latest Episode, New Release, New Added, Just Completed, Top Anime |
| `search` | Pencarian + pagination lewat `/filter?keyword=...&page=...` |
| `load` | Detail judul: poster, banner, sinopsis, tahun, genre, status, skor, episode, rekomendasi |
| `loadStreams` | Resolusi server sub/dub/ssub menjadi tautan M3U8/MP4 beserta subtitle |

## Cara pakai

1. Di aplikasi pemutar, buka menu **Extensions / Sumber → Add Repository**.
2. Masukkan URL repository ini:

   ```
   https://raw.githubusercontent.com/cheepmenow/sky-anw-a8b1fd3790a9/main/repo.json
   ```

3. Pilih sumber **AniWaves** lalu aktifkan.

Build paket di `dist/` dijalankan otomatis oleh GitHub Actions setiap kali ada perubahan yang di-push.

## Catatan

- Semua URL dibangun dari `manifest.baseUrl`, jadi domain bisa diganti dari pengaturan sumber tanpa mengubah kode.
- Ketersediaan server streaming bergantung sepenuhnya pada situs sumber; tidak ada file video yang disimpan di repository ini.
- Gunakan hanya untuk kepentingan pribadi dan patuhi hukum/aturan di wilayah kamu.
