# Chronicles — Multiplayer RPG prototype 0.1

Prototype awal untuk Netlify + Supabase + AI story function.

## Yang sudah ada
- Buat universe dengan tema pilihan dan kode room.
- Join universe memakai kode.
- Karakter, status, lokasi, dan cerita pribadi disimpan per pemain.
- Story generator server-side (Netlify Function) memakai OpenAI API.
- UI daftar pemain dan status realtime presence.
- Aksi pribadi menghasilkan adegan baru untuk karakter itu.
- Jam dunia bertambah saat pemain mengambil tindakan; tidak ada simulasi offline.

## Setup

### 1. Buat project Supabase
1. Buat project di https://supabase.com.
2. Buka SQL Editor dan jalankan seluruh isi `supabase-schema.sql`.
3. Buka Project Settings → API, salin Project URL dan anon/public key.
4. Edit `app.js`, ganti:
   - `https://YOUR-PROJECT.supabase.co`
   - `YOUR_SUPABASE_ANON_KEY`

### 2. Deploy ke Netlify
1. Upload folder project ini ke repository GitHub.
2. Di Netlify pilih Add new site → Import from Git.
3. Build command kosong; publish directory `.`.
4. Tambahkan environment variable `OPENAI_API_KEY` di Site configuration → Environment variables.
   - Opsional: `OPENAI_MODEL` (default `gpt-6-luna`), `SUPABASE_URL` dan `SUPABASE_KEY` (default sama dengan `app.js`). Jika ganti project Supabase, isi keduanya.
5. Deploy.

### 3. Main
- Buka URL Netlify.
- Pemain pertama mengisi nama + nama universe + tema, lalu klik Buat universe baru.
- Bagikan kode room ke teman.
- Teman mengisi nama + kode room, lalu klik Gabung.
- Setiap pemain memilih tindakan sendiri. Cerita tersimpan di karakter masing-masing.

### Cek AI
Buka `/.netlify/functions/story` di browser: harus tampil `"openaiKey":true` dan nama model. Ini hanya memastikan key terpasang; uji validitasnya dengan memainkan satu giliran.

### Tes otomatis
`node --test tests/*.test.mjs` (memakai Supabase dan OpenAI tiruan).

## Batasan prototype yang perlu diketahui
- Ini fondasi MVP, belum aman untuk publik: SQL memakai policy terbuka untuk uji coba. Jangan masukkan data pribadi atau gunakan untuk room publik sebelum autentikasi, validasi server, dan aturan akses per universe dibuat.
- Presence realtime menunjukkan pemain aktif selama koneksi berjalan, tetapi penanda `online` di tabel masih sederhana. Jika tab ditutup paksa, status database bisa tertinggal. Presence channel lebih akurat untuk sesi aktif.
- Jam dunia pada prototype maju 5 menit setiap tindakan, bukan detik demi detik. Ini sengaja supaya dunia tidak maju ketika semua pemain offline.
- Encounter pemain yang berada di lokasi sama, chat, trading, combat PvP, dan sinkronisasi event global masih tahap berikutnya.
- Untuk produksi, jangan menaruh service-role key atau OpenAI key di frontend. API key OpenAI hanya di Netlify environment variables.
- Function memakai OpenAI Chat Completions dengan structured output. Model diatur lewat `OPENAI_MODEL`.

## Roadmap
1. Auth + join via invite code.
2. Encounter feed: pemain lain yang berada di lokasi sama.
3. Chat dan interaksi antar karakter.
4. World events yang berdampak ke semua karakter.
5. Clock aggregation yang benar: dunia aktif selama minimal satu pemain hadir, freeze ketika presence kosong.
6. Moderasi, batas biaya AI, retry, dan validasi output AI.
7. 
