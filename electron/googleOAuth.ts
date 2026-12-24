import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { BrowserWindow, net, safeStorage, shell } from 'electron';
import type { ChromeSignInResult, Song, YtAccountInfo } from '../shared/types';
import type { PublishConfigManager } from './publishConfig';

interface StoredOAuthSession {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: number;
  name: string | null;
  email: string | null;
  photoUrl: string | null;
}

const SCOPES = [
  'openid',
  'email',
  'profile',
  'https://www.googleapis.com/auth/youtube.readonly',
].join(' ');

function base64Url(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function parseIsoDurationSec(iso: string | undefined): number | null {
  if (!iso) return null;
  const m = iso.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!m) return null;
  const h = parseInt(m[1] || '0', 10);
  const min = parseInt(m[2] || '0', 10);
  const s = parseInt(m[3] || '0', 10);
  const total = h * 3600 + min * 60 + s;
  return total > 0 ? total : null;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderCallbackPage(success: boolean, title: string, detail: string): string {
  const accent = success ? '#34d399' : '#e25563';
  const safeTitle = escapeHtml(title);
  const safeDetail = escapeHtml(detail);
  return `<!DOCTYPE html>
<html lang="id"><head><meta charset="utf-8"><title>AuvaDesk Login</title>
<style>
  body { margin:0; min-height:100vh; display:flex; align-items:center; justify-content:center;
    background:#0f0f12; color:#f4f4f6; font-family:system-ui,-apple-system,sans-serif; padding:24px; }
  .card { max-width:440px; width:100%; background:#18181d; border:1px solid rgba(255,255,255,0.1);
    border-radius:16px; padding:28px; text-align:center; box-shadow:0 16px 40px rgba(0,0,0,0.45); }
  .badge { display:inline-block; padding:4px 12px; border-radius:999px; font-size:12px; font-weight:700;
    color:${accent}; border:1px solid ${accent}; margin-bottom:14px; }
  h1 { font-size:20px; margin:0 0 10px; }
  p { font-size:14px; color:#a1a1aa; line-height:1.5; margin:0; }
</style></head><body>
  <div class="card">
    <div class="badge">${success ? 'AUVADESK TERHUBUNG' : 'LOGIN GAGAL'}</div>
    <h1>${safeTitle}</h1>
    <p>${safeDetail}</p>
  </div>
</body></html>`;
}

export class GoogleChromeOAuth {
  private tokenPath: string;
  private activeServer: http.Server | null = null;
  private activeCancel: (() => void) | null = null;
  private sessionCache: StoredOAuthSession | null = null;

  constructor(userDataDir: string, private configMgr: PublishConfigManager) {
    this.tokenPath = path.join(userDataDir, 'google-oauth.enc');
    this.sessionCache = this.loadSession();
  }

  private loadSession(): StoredOAuthSession | null {
    try {
      if (!fs.existsSync(this.tokenPath)) return null;
      const raw = fs.readFileSync(this.tokenPath);
      let jsonStr: string;
      if (raw[0] === 0x7b) {
        // Plain JSON fallback if OS encryption was unavailable
        jsonStr = raw.toString('utf8');
      } else if (safeStorage.isEncryptionAvailable()) {
        jsonStr = safeStorage.decryptString(raw);
      } else {
        return null;
      }
      const parsed = JSON.parse(jsonStr) as StoredOAuthSession;
      if (!parsed.accessToken) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  private saveSession(sess: StoredOAuthSession): void {
    this.sessionCache = sess;
    fs.mkdirSync(path.dirname(this.tokenPath), { recursive: true });
    const raw = JSON.stringify(sess);
    if (safeStorage.isEncryptionAvailable()) {
      fs.writeFileSync(this.tokenPath, safeStorage.encryptString(raw));
    } else {
      fs.writeFileSync(this.tokenPath, raw, 'utf8');
    }
  }

  isSignedIn(): boolean {
    return Boolean(this.sessionCache?.accessToken);
  }

  getAccountInfo(): YtAccountInfo {
    const configured = this.configMgr.isOAuthConfigured();
    if (!this.sessionCache) {
      return {
        signedIn: false,
        name: null,
        handle: null,
        photoUrl: null,
        authMode: null,
        oauthConfigured: configured,
      };
    }
    return {
      signedIn: true,
      name: this.sessionCache.name || 'Akun Google',
      handle: this.sessionCache.email,
      photoUrl: this.sessionCache.photoUrl,
      authMode: 'chrome_oauth',
      oauthConfigured: configured,
    };
  }

  async signOut(): Promise<void> {
    const token = this.sessionCache?.refreshToken || this.sessionCache?.accessToken;
    this.sessionCache = null;
    try {
      if (fs.existsSync(this.tokenPath)) fs.unlinkSync(this.tokenPath);
    } catch {
      // Ignore cleanup error
    }
    if (token) {
      net.fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, {
        method: 'POST',
      }).catch(() => {});
    }
  }

  cancelPendingSignIn(): void {
    this.activeCancel?.();
    this.activeCancel = null;
    if (this.activeServer) {
      try {
        this.activeServer.close();
        this.activeServer.closeAllConnections?.();
      } catch {}
      this.activeServer = null;
    }
  }

  /**
   * RFC 8252 Native Desktop OAuth 2.0 + PKCE using the user's real default browser (Chrome).
   * Users click their existing signed-in Google account with 1 click (no re-typing passwords).
   */
  async signInViaBrowser(mainWindow: BrowserWindow | null): Promise<ChromeSignInResult> {
    const cfg = this.configMgr.getConfig();
    if (!this.configMgr.isOAuthConfigured()) {
      return {
        ok: false,
        needsClientId: true,
        account: this.getAccountInfo(),
        error:
          'Google OAuth Client ID (tipe Desktop) belum diisi. Isi sekali di Pengaturan > Akun (atau resources/publish-config.json) agar login bisa langsung membuka Chrome.',
      };
    }

    this.cancelPendingSignIn();

    const codeVerifier = base64Url(crypto.randomBytes(48));
    const codeChallenge = base64Url(crypto.createHash('sha256').update(codeVerifier).digest());
    const expectedState = crypto.randomBytes(20).toString('hex');

    return new Promise<ChromeSignInResult>((resolve) => {
      let settled = false;
      const done = (result: ChromeSignInResult) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeoutId);
        if (this.activeCancel === cancel) this.activeCancel = null;
        try {
          server.close();
          server.closeAllConnections?.();
        } catch {}
        if (this.activeServer === server) this.activeServer = null;
        if (mainWindow && !mainWindow.isDestroyed()) {
          if (mainWindow.isMinimized()) mainWindow.restore();
          mainWindow.show();
          mainWindow.focus();
        }
        resolve(result);
      };
      const cancel = () => {
        done({ ok: false, account: this.getAccountInfo(), error: 'Login dibatalkan.' });
      };
      this.activeCancel = cancel;

      const server = http.createServer(async (req, res) => {
        try {
          const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
          if (reqUrl.pathname !== '/oauth/callback') {
            res.writeHead(404);
            res.end('Not found');
            return;
          }

          const errParam = reqUrl.searchParams.get('error');
          const code = reqUrl.searchParams.get('code');
          const state = reqUrl.searchParams.get('state');

          if (errParam) {
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(
              renderCallbackPage(
                false,
                'Login dibatalkan',
                'Akses Google tidak disetujui. Anda bisa menutup tab ini dan kembali ke AuvaDesk.'
              )
            );
            done({ ok: false, account: this.getAccountInfo(), error: `OAuth dibatalkan: ${errParam}` });
            return;
          }

          if (!code || state !== expectedState) {
            res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(renderCallbackPage(false, 'State tidak valid', 'Silakan coba masuk kembali dari AuvaDesk.'));
            done({ ok: false, account: this.getAccountInfo(), error: 'Verifikasi state OAuth gagal.' });
            return;
          }

          const addr = server.address();
          const port = typeof addr === 'object' && addr ? addr.port : 0;
          const redirectUri = `http://127.0.0.1:${port}/oauth/callback`;

          // Exchange authorization code + PKCE verifier for tokens
          const tokenBody = new URLSearchParams({
            client_id: cfg.googleOAuthClientId,
            code,
            code_verifier: codeVerifier,
            grant_type: 'authorization_code',
            redirect_uri: redirectUri,
          });
          if (cfg.googleOAuthClientSecret) {
            tokenBody.set('client_secret', cfg.googleOAuthClientSecret);
          }

          const tokenRes = await net.fetch('https://oauth2.googleapis.com/token', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: tokenBody.toString(),
            signal: AbortSignal.timeout(12000),
          });
          const tokenJson = (await tokenRes.json()) as {
            access_token?: string;
            refresh_token?: string;
            expires_in?: number;
            error?: string;
            error_description?: string;
          };

          if (!tokenRes.ok || !tokenJson.access_token) {
            const msg = tokenJson.error_description || tokenJson.error || `HTTP ${tokenRes.status}`;
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(renderCallbackPage(false, 'Gagal menukar token Google', msg));
            done({ ok: false, account: this.getAccountInfo(), error: msg });
            return;
          }

          // Fetch official Google user profile
          let name: string | null = null;
          let email: string | null = null;
          let photoUrl: string | null = null;
          try {
            const profRes = await net.fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
              headers: { Authorization: `Bearer ${tokenJson.access_token}` },
              signal: AbortSignal.timeout(8000),
            });
            if (profRes.ok) {
              const p = (await profRes.json()) as { name?: string; email?: string; picture?: string };
              name = p.name || null;
              email = p.email || null;
              photoUrl = p.picture || null;
            }
          } catch {
            // Optional profile fields
          }

          this.saveSession({
            accessToken: tokenJson.access_token,
            refreshToken: tokenJson.refresh_token || null,
            expiresAt: Date.now() + (tokenJson.expires_in || 3600) * 1000,
            name,
            email,
            photoUrl,
          });

          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(
            renderCallbackPage(
              true,
              `Selamat datang, ${name || 'Pengguna AuvaDesk'}!`,
              'Akun Google Anda sudah terhubung dengan aman ke AuvaDesk. Anda boleh menutup tab ini sekarang.'
            )
          );
          done({ ok: true, account: this.getAccountInfo() });
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'OAuth error';
          if (!res.headersSent) {
            res.writeHead(500, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(renderCallbackPage(false, 'Terjadi kesalahan', msg));
          }
          done({ ok: false, account: this.getAccountInfo(), error: msg });
        }
      });

      const timeoutId = setTimeout(() => {
        done({
          ok: false,
          account: this.getAccountInfo(),
          error: 'Waktu tunggu login browser habis (3 menit). Silakan coba lagi.',
        });
      }, 180_000);

      server.on('error', (err) => {
        done({ ok: false, account: this.getAccountInfo(), error: err.message });
      });

      server.listen(0, '127.0.0.1', () => {
        this.activeServer = server;
        const addr = server.address();
        const port = typeof addr === 'object' && addr ? addr.port : 0;
        const redirectUri = `http://127.0.0.1:${port}/oauth/callback`;

        const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
        authUrl.searchParams.set('client_id', cfg.googleOAuthClientId);
        authUrl.searchParams.set('redirect_uri', redirectUri);
        authUrl.searchParams.set('response_type', 'code');
        authUrl.searchParams.set('scope', SCOPES);
        authUrl.searchParams.set('code_challenge', codeChallenge);
        authUrl.searchParams.set('code_challenge_method', 'S256');
        authUrl.searchParams.set('state', expectedState);
        authUrl.searchParams.set('access_type', 'offline');
        authUrl.searchParams.set('prompt', 'select_account');

        shell.openExternal(authUrl.toString()).catch((err) => {
          done({ ok: false, account: this.getAccountInfo(), error: String(err) });
        });
      });
    });
  }

  private async getValidAccessToken(): Promise<string | null> {
    if (!this.sessionCache) return null;
    if (this.sessionCache.expiresAt > Date.now() + 60_000) {
      return this.sessionCache.accessToken;
    }
    if (!this.sessionCache.refreshToken) {
      return this.sessionCache.expiresAt > Date.now() ? this.sessionCache.accessToken : null;
    }
    const cfg = this.configMgr.getConfig();
    if (!cfg.googleOAuthClientId) return null;

    try {
      const body = new URLSearchParams({
        client_id: cfg.googleOAuthClientId,
        refresh_token: this.sessionCache.refreshToken,
        grant_type: 'refresh_token',
      });
      if (cfg.googleOAuthClientSecret) body.set('client_secret', cfg.googleOAuthClientSecret);

      const res = await net.fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) return null;
      const json = (await res.json()) as { access_token?: string; expires_in?: number };
      if (!json.access_token) return null;

      this.saveSession({
        ...this.sessionCache,
        accessToken: json.access_token,
        expiresAt: Date.now() + (json.expires_in || 3600) * 1000,
      });
      return json.access_token;
    } catch {
      return null;
    }
  }

  /**
   * Syncs the user's liked YouTube/YouTube Music videos and personal playlists via official YouTube Data API v3.
   */
  async fetchYouTubeLibrary(): Promise<{
    likedSongs: Song[];
    playlists: Array<{ id: string; title: string; songs: Song[] }>;
  }> {
    const token = await this.getValidAccessToken();
    if (!token) throw new Error('Sesi OAuth Google telah kedaluwarsa. Silakan masuk ulang lewat Chrome.');

    const authHeaders = { Authorization: `Bearer ${token}` };
    const likedSongs: Song[] = [];
    const playlists: Array<{ id: string; title: string; songs: Song[] }> = [];

    // 1. Fetch liked videos (myRating=like)
    const likedRes = await net.fetch(
      'https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails&myRating=like&maxResults=50',
      { headers: authHeaders, signal: AbortSignal.timeout(12000) }
    );
    if (likedRes.status === 401) {
      throw new Error('Sesi OAuth Google ditolak (401). Silakan masuk ulang lewat Chrome.');
    }
    if (likedRes.ok) {
      const likedJson = (await likedRes.json()) as {
        items?: Array<{
          id?: string;
          snippet?: {
            title?: string;
            channelTitle?: string;
            thumbnails?: Record<string, { url?: string }>;
          };
          contentDetails?: { duration?: string };
        }>;
      };
      for (const item of likedJson.items ?? []) {
        if (!item.id || !item.snippet?.title) continue;
        const thumbs = item.snippet.thumbnails;
        const thumb = thumbs?.high?.url || thumbs?.medium?.url || thumbs?.default?.url || null;
        const artist = (item.snippet.channelTitle || 'YouTube').replace(/\s*-\s*Topic$/i, '').trim();
        likedSongs.push({
          id: item.id,
          title: item.snippet.title,
          artistNames: artist,
          artistIds: '',
          albumId: null,
          albumTitle: null,
          durationSec: parseIsoDurationSec(item.contentDetails?.duration),
          thumbnailUrl: thumb,
          explicit: false,
          isVideo: false,
          likedAt: Date.now(),
          addedAt: Date.now(),
          source: 'ytmusic',
        });
      }
    }

    // 2. Fetch user's YouTube playlists + track items
    const plRes = await net.fetch(
      'https://www.googleapis.com/youtube/v3/playlists?part=snippet,contentDetails&mine=true&maxResults=20',
      { headers: authHeaders, signal: AbortSignal.timeout(12000) }
    );
    if (plRes.status === 401) {
      throw new Error('Sesi OAuth Google ditolak (401). Silakan masuk ulang lewat Chrome.');
    }
    if (!likedRes.ok && !plRes.ok) {
      throw new Error(`YouTube Data API gagal (HTTP ${likedRes.status}/${plRes.status}).`);
    }
    if (plRes.ok) {
      const plJson = (await plRes.json()) as {
        items?: Array<{ id?: string; snippet?: { title?: string } }>;
      };
      for (const pl of plJson.items ?? []) {
        if (!pl.id || !pl.snippet?.title) continue;
        try {
          const itemsRes = await net.fetch(
            `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet,contentDetails&playlistId=${encodeURIComponent(pl.id)}&maxResults=50`,
            { headers: authHeaders, signal: AbortSignal.timeout(10000) }
          );
          if (!itemsRes.ok) continue;
          const itemsJson = (await itemsRes.json()) as {
            items?: Array<{
              contentDetails?: { videoId?: string };
              snippet?: {
                title?: string;
                videoOwnerChannelTitle?: string;
                channelTitle?: string;
                thumbnails?: Record<string, { url?: string }>;
              };
            }>;
          };
          const plSongs: Song[] = [];
          for (const it of itemsJson.items ?? []) {
            const vid = it.contentDetails?.videoId;
            const title = it.snippet?.title;
            if (!vid || !title || title === 'Deleted video' || title === 'Private video') continue;
            const thumbs = it.snippet?.thumbnails;
            const thumb = thumbs?.high?.url || thumbs?.medium?.url || thumbs?.default?.url || null;
            const artist = (it.snippet?.videoOwnerChannelTitle || it.snippet?.channelTitle || 'YouTube')
              .replace(/\s*-\s*Topic$/i, '')
              .trim();
            plSongs.push({
              id: vid,
              title,
              artistNames: artist,
              artistIds: '',
              albumId: null,
              albumTitle: pl.snippet.title,
              durationSec: null,
              thumbnailUrl: thumb,
              explicit: false,
              isVideo: false,
              likedAt: null,
              addedAt: Date.now(),
              source: 'ytmusic',
            });
          }
          if (plSongs.length > 0) {
            playlists.push({ id: pl.id, title: pl.snippet.title, songs: plSongs });
          }
        } catch {
          // Skip playlist on transient API error
        }
      }
    }

    return { likedSongs, playlists };
  }
}
