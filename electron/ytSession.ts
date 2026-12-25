import crypto from 'node:crypto';
import { BrowserWindow, net, session } from 'electron';
import type { YtAccountInfo } from '../shared/types';

export const YTM_PARTITION = 'persist:ytmusic';
export const CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36';

export class YtMusicSession {
  private loginWin: BrowserWindow | null = null;
  private onAccountChangedCb: ((info: YtAccountInfo) => void) | null = null;

  getSession() {
    const ses = session.fromPartition(YTM_PARTITION);
    ses.setUserAgent(CHROME_UA);
    return ses;
  }

  onAccountChanged(cb: (info: YtAccountInfo) => void): void {
    this.onAccountChangedCb = cb;
  }

  // Build SAPISIDHASH + Cookie headers for authenticated InnerTube calls when logged in
  async getAuthHeaders(): Promise<Record<string, string>> {
    try {
      const ses = this.getSession();
      const cookies = await ses.cookies.get({ domain: 'youtube.com' });
      if (!cookies.length) return {};

      const cookieStr = cookies.map((c) => `${c.name}=${c.value}`).join('; ');
      const sapisid =
        cookies.find((c) => c.name === 'SAPISID')?.value ||
        cookies.find((c) => c.name === '__Secure-3PAPISID')?.value ||
        cookies.find((c) => c.name === '__Secure-1PAPISID')?.value;

      const headers: Record<string, string> = {
        Cookie: cookieStr,
      };
      if (sapisid) {
        const ts = Math.floor(Date.now() / 1000);
        const origin = 'https://music.youtube.com';
        const hash = crypto.createHash('sha1').update(`${ts} ${sapisid} ${origin}`).digest('hex');
        headers.Authorization = `SAPISIDHASH ${ts}_${hash}`;
        headers['X-Origin'] = origin;
        headers['X-Goog-AuthUser'] = '0';
      }
      return headers;
    } catch {
      return {};
    }
  }

  async getAccountInfo(): Promise<YtAccountInfo> {
    try {
      const authHeaders = await this.getAuthHeaders();
      if (!authHeaders.Authorization) {
        return { signedIn: false, name: null, handle: null, photoUrl: null };
      }

      const res = await net.fetch('https://music.youtube.com/youtubei/v1/account/account_menu?prettyPrint=false', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': CHROME_UA,
          Origin: 'https://music.youtube.com',
          Referer: 'https://music.youtube.com/',
          'X-YouTube-Client-Name': '67',
          'X-YouTube-Client-Version': '1.20250312.01.00',
          ...authHeaders,
        },
        body: JSON.stringify({
          context: {
            client: {
              clientName: 'WEB_REMIX',
              clientVersion: '1.20250312.01.00',
              hl: 'id',
              gl: 'ID',
            },
          },
        }),
        signal: AbortSignal.timeout(8000),
      });

      if (!res.ok) {
        return { signedIn: true, name: 'YouTube Music', handle: null, photoUrl: null };
      }
      const json = (await res.json()) as Record<string, unknown>;
      const raw = JSON.stringify(json);
      // Extract activeAccountHeaderRenderer fields safely
      let name: string | null = null;
      let handle: string | null = null;
      let photoUrl: string | null = null;

      const walk = (n: unknown) => {
        if (!n || typeof n !== 'object') return;
        const r = n as Record<string, unknown>;
        if (r.activeAccountHeaderRenderer && typeof r.activeAccountHeaderRenderer === 'object') {
          const h = r.activeAccountHeaderRenderer as Record<string, unknown>;
          const getTxt = (x: unknown) => {
            if (!x || typeof x !== 'object') return null;
            const o = x as Record<string, unknown>;
            if (typeof o.simpleText === 'string') return o.simpleText;
            if (Array.isArray(o.runs)) return o.runs.map((z) => String((z as Record<string, unknown>).text ?? '')).join('');
            return null;
          };
          name = getTxt(h.accountName);
          handle = getTxt(h.channelHandle) || getTxt(h.email);
          const thumbs = (h.accountPhoto as { thumbnails?: Array<{ url?: string }> } | undefined)?.thumbnails;
          photoUrl = thumbs?.[thumbs.length - 1]?.url ?? null;
          return;
        }
        for (const v of Object.values(r)) walk(v);
      };
      walk(json);

      if (!name && raw.includes('SIGN_IN')) {
        return { signedIn: false, name: null, handle: null, photoUrl: null };
      }

      return {
        signedIn: true,
        name: name || 'YouTube Music',
        handle,
        photoUrl,
      };
    } catch {
      return { signedIn: false, name: null, handle: null, photoUrl: null };
    }
  }

  // Opens an official Google Sign-In BrowserWindow (passwords stay strictly on accounts.google.com)
  async openGoogleLogin(parent: BrowserWindow | null): Promise<YtAccountInfo> {
    if (this.loginWin && !this.loginWin.isDestroyed()) {
      this.loginWin.focus();
      return this.getAccountInfo();
    }

    const ses = this.getSession();

    return new Promise((resolve) => {
      const win = new BrowserWindow({
        width: 520,
        height: 680,
        parent: parent ?? undefined,
        modal: false,
        title: 'Masuk ke YouTube Music (Google)',
        autoHideMenuBar: true,
        backgroundColor: '#121216',
        webPreferences: {
          partition: YTM_PARTITION,
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
        },
      });
      this.loginWin = win;
      win.webContents.setUserAgent(CHROME_UA);

      let finished = false;
      const done = async () => {
        if (finished) return;
        finished = true;
        const info = await this.getAccountInfo();
        this.onAccountChangedCb?.(info);
        if (!win.isDestroyed()) win.close();
        this.loginWin = null;
        resolve(info);
      };

      const checkIfLoggedIn = async (url: string) => {
        if (finished) return;
        if (url.startsWith('https://music.youtube.com')) {
          const cookies = await ses.cookies.get({ domain: 'youtube.com' });
          const hasAuth = cookies.some((c) => c.name === 'SAPISID' || c.name === '__Secure-3PAPISID');
          if (hasAuth) {
            setTimeout(() => done(), 600);
          }
        }
      };

      win.webContents.on('did-navigate', (_e, url) => checkIfLoggedIn(url));
      win.webContents.on('did-navigate-in-page', (_e, url) => checkIfLoggedIn(url));
      win.on('closed', () => {
        this.loginWin = null;
        if (!finished) {
          finished = true;
          this.getAccountInfo().then((info) => {
            this.onAccountChangedCb?.(info);
            resolve(info);
          });
        }
      });

      win.loadURL('https://accounts.google.com/ServiceLogin?continue=https%3A%2F%2Fmusic.youtube.com', {
        userAgent: CHROME_UA,
      });
    });
  }

  async signOut(): Promise<YtAccountInfo> {
    const ses = this.getSession();
    await ses.clearStorageData({ storages: ['cookies', 'localstorage', 'indexdb', 'serviceworkers'] });
    const info: YtAccountInfo = { signedIn: false, name: null, handle: null, photoUrl: null };
    this.onAccountChangedCb?.(info);
    return info;
  }

  destroy(): void {
    if (this.loginWin && !this.loginWin.isDestroyed()) {
      this.loginWin.destroy();
    }
    this.loginWin = null;
  }
}

export const ytSession = new YtMusicSession();
