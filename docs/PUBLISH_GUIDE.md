# Panduan Publikasi AuvaDesk (Login Chrome OAuth & Auto-Update Tanpa Unduh Ulang `.exe`)

Dokumen ini menjelaskan langkah praktis sebelum merilis **AuvaDesk** ke pengguna publik agar:
1. Pengguna bisa **Masuk lewat Browser Chrome** (1 klik pilih akun Google yang sudah login di Chrome, tanpa ketik ulang sandi).
2. Pengguna menerima **pembaruan otomatis delta (`.blockmap`)** langsung di dalam aplikasi tanpa perlu mengunduh ulang installer `.exe`.

---

## 1. Setup Login Google lewat Browser Chrome (Gratis, ~2 Menit)

AuvaDesk memakai standar resmi **Google OAuth 2.0 + PKCE (RFC 8252)** melalui browser bawaan sistem (`shell.openExternal`) dengan loopback redirect `http://127.0.0.1:<port>/oauth/callback`. Cara ini aman dari deteksi antivirus (tidak pernah membaca cookie Chrome secara ilegal) dan pengguna tidak perlu mengetik sandi ulang.

1. Buka [Google Cloud Console Credentials](https://console.cloud.google.com/apis/credentials).
2. Buat project baru (misal: `AuvaDesk`).
3. Buka **APIs & Services > Library**, lalu aktifkan **YouTube Data API v3**.
4. Buka **OAuth consent screen**:
   - Pilih **External**.
   - Isi nama aplikasi `AuvaDesk`, email dukungan, dan tambahkan scope `openid`, `email`, `profile`, `https://www.googleapis.com/auth/youtube.readonly`.
   - Selama tahap testing, tambahkan email akun Google kamu di bagian **Test users**. Saat siap untuk publik luas, klik **Publish App**.
5. Buka **Credentials > Create Credentials > OAuth client ID**:
   - Application type: **Desktop app**
   - Name: `AuvaDesk Windows`
6. Salin **Client ID** (dan **Client Secret** jika diberikan oleh Google untuk tipe Desktop app).
7. Simpan kredensial dengan aman:
   - **Untuk rilis publik (wajib via GitHub Secrets)**: simpan ke **GitHub Repository Secrets** (`AUVA_GOOGLE_CLIENT_ID` dan `AUVA_GOOGLE_CLIENT_SECRET`). Workflow `.github/workflows/release.yml` akan otomatis menyuntikkannya ke `resources/publish-config.json` saat build installer `.exe`.
   - **Untuk uji coba lokal (`npm start`)**: buat berkas `resources/publish-config.local.json` (sudah masuk `.gitignore` dan dikecualikan dari paket build) berisi:
     ```json
     {
       "googleOAuthClientId": "1234567890-xxxx.apps.googleusercontent.com",
       "googleOAuthClientSecret": "GOCSPX-xxxx",
       "githubOwner": "ZyuuDev",
       "githubRepo": "AuvaDesk"
     }
     ```
   - **Penting**: jangan pernah menulis atau meng-commit `googleOAuthClientSecret` ke `resources/publish-config.json` pada repository publik.

---

## 2. Setup Auto-Update Otomatis (Pengguna Tidak Perlu Download Ulang `.exe`)

AuvaDesk sudah terintegrasi dengan `electron-updater` + `differentialPackage: true` (`.blockmap`) di `package.json`.

### Persiapan Sekali Saja
1. Pastikan `"owner": "ZyuuDev"` dan `"repo": "AuvaDesk"` di bagian `"publish"` pada `package.json` sudah sesuai dengan repository GitHub kamu.
2. Di repository GitHub kamu, masuk ke **Settings > Secrets and variables > Actions**, lalu tambahkan (opsional jika ingin login Chrome otomatis terpasang saat CI build):
   - `AUVA_GOOGLE_CLIENT_ID`
   - `AUVA_GOOGLE_CLIENT_SECRET`

### Cara Merilis Versi Baru (Contoh: `v1.0.1`)
1. Naikkan `"version"` di `package.json` (misalnya dari `"1.0.0"` menjadi `"1.0.1"`).
2. Commit dan push tag git:
   ```powershell
   git add .
   git commit -m "Release v1.0.1"
   git tag v1.0.1
   git push origin main --tags
   ```
3. Workflow `.github/workflows/release.yml` otomatis berjalan di GitHub Actions dan mengunggah 3 berkas ke **GitHub Releases**:
   - `AuvaDesk Setup 1.0.1.exe` (untuk pengguna baru)
   - `AuvaDesk Setup 1.0.1.exe.blockmap` (peta delta untuk pengguna lama)
   - `latest.yml` (manifest versi terbaru)
4. Semua pengguna yang sudah menginstal AuvaDesk akan otomatis melihat banner **Pembaruan v1.0.1 tersedia**, aplikasi hanya mengunduh bagian delta yang berubah, lalu klik **Mulai Ulang & Perbarui** untuk memasang otomatis.

### Alternatif Build Lokal Manual
```powershell
$env:GH_TOKEN = "github_pat_kamu"
npm run dist:publish
```

---

## 3. Catatan Windows SmartScreen (Opsional untuk Skala Publik Besar)
Installer `.exe` yang belum ditandatangani digital (*code-signed*) biasanya memunculkan peringatan *Windows protected your PC* saat pertama kali dijalankan oleh pengguna baru. Untuk menghilangkannya saat distribusi massal, kamu dapat menggunakan layanan penandatanganan kode seperti **Azure Trusted Signing** atau sertifikat Authenticode OV/EV lalu memasangnya lewat variabel lingkungan `CSC_LINK` & `CSC_KEY_PASSWORD` pada GitHub Actions.
