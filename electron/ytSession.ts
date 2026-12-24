import crypto from 'node:crypto';
import { BrowserWindow, net, session } from 'electron';
import type { YtAccountInfo } from '../shared/types';

export const YTM_PARTITION = 'persist:ytmusic';
export const CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36';

export interface CapturedFullStream {
  videoId: string;
  baseUrl: string;
  itag: number;
  mimeType: string;
  contentLength: number;
  userAgent: string;
  origin: string;
  referer: string;
  cookieHeader: string;
  capturedAt: number;
}

export class YtMusicSession {
  private resolverWin: BrowserWindow | null = null;
  private loginWin: BrowserWindow | null = null;
  private warming = false;
  private warmed = false;
  private captureQueue: Promise<unknown> = Promise.resolve();
  private expectedClenMap = new Map<string, number>();
  private validClensByVideo = new Map<string, Set<number>>();
  private fullCache = new Map<string, CapturedFullStream>();
  private inFlight = new Map<string, Promise<CapturedFullStream | null>>();
  private activeCaptureCancel: (() => void) | null = null;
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
        this.fullCache.clear(); // Refresh streams with newly authenticated session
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
    this.fullCache.clear();
    this.warmed = false;
    if (this.resolverWin && !this.resolverWin.isDestroyed()) {
      this.resolverWin.loadURL('about:blank').catch(() => {});
    }
    const info: YtAccountInfo = { signedIn: false, name: null, handle: null, photoUrl: null };
    this.onAccountChangedCb?.(info);
    return info;
  }

  // Ensure a muted hidden Chromium BrowserWindow is pre-warmed on music.youtube.com
  // with CDP Fetch interception that strips serverAbrStreamingUrl so YouTube Music always
  // emits standard full-length DASH audio/webm streams (with valid PO-token & n-param).
  private ensureResolverWindow(): BrowserWindow {
    if (this.resolverWin && !this.resolverWin.isDestroyed()) {
      return this.resolverWin;
    }
    this.getSession();
    const win = new BrowserWindow({
      show: false,
      width: 800,
      height: 600,
      webPreferences: {
        partition: YTM_PARTITION,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        backgroundThrottling: false,
      },
    });
    win.webContents.setUserAgent(CHROME_UA);
    win.webContents.setAudioMuted(true);

    // Attach built-in Chromium DevTools Fetch interceptor to disable SABR on /youtubei/v1/player
    try {
      const dbg = win.webContents.debugger;
      dbg.attach('1.3');
      dbg
        .sendCommand('Fetch.enable', {
          patterns: [{ urlPattern: '*youtubei/v1/player*', requestStage: 'Response' }],
        })
        .catch(() => {});

      dbg.on('message', async (_event, method, params) => {
        if (method !== 'Fetch.requestPaused') return;
        const { requestId, responseStatusCode, responseHeaders } = params as {
          requestId: string;
          responseStatusCode?: number;
          responseHeaders?: Array<{ name: string; value: string }>;
        };
        try {
          const bodyObj = (await dbg.sendCommand('Fetch.getResponseBody', { requestId })) as {
            body: string;
            base64Encoded?: boolean;
          };
          const rawStr = bodyObj.base64Encoded
            ? Buffer.from(bodyObj.body, 'base64').toString('utf8')
            : bodyObj.body;
          const json = JSON.parse(rawStr) as {
            videoDetails?: { videoId?: string };
            streamingData?: {
              serverAbrStreamingUrl?: string;
              adaptiveFormats?: Array<{ mimeType?: string; contentLength?: string }>;
            };
          };
          if (json?.streamingData?.serverAbrStreamingUrl) {
            delete json.streamingData.serverAbrStreamingUrl;
          }
          // Record valid audio contentLengths for this exact videoId (without mutating adaptiveFormats)
          // so onBeforeSendHeaders never captures an ad or a prefetched next-in-queue track!
          const vid = json?.videoDetails?.videoId;
          if (vid && Array.isArray(json?.streamingData?.adaptiveFormats)) {
            const set = this.validClensByVideo.get(vid) ?? new Set<number>();
            for (const f of json.streamingData.adaptiveFormats) {
              const c = parseInt(f.contentLength || '0', 10);
              if (c > 0 && f.mimeType?.startsWith('audio/')) set.add(c);
            }
            if (set.size > 0) this.validClensByVideo.set(vid, set);
          }
          const cleanHeaders = (responseHeaders ?? []).filter(
            (h) => !['content-length', 'content-encoding'].includes(h.name.toLowerCase())
          );
          await dbg.sendCommand('Fetch.fulfillRequest', {
            requestId,
            responseCode: responseStatusCode || 200,
            responseHeaders: cleanHeaders,
            body: Buffer.from(JSON.stringify(json), 'utf8').toString('base64'),
          });
        } catch {
          await dbg.sendCommand('Fetch.continueRequest', { requestId }).catch(() => {});
        }
      });
    } catch {
      // Fallback gracefully if debugger attach is unavailable
    }

    win.on('closed', () => {
      this.resolverWin = null;
      this.warmed = false;
    });

    this.resolverWin = win;
    return win;
  }

  invalidateCachedStream(videoId: string): void {
    this.fullCache.delete(videoId);
  }

  warmUp(): void {
    if (this.warming || this.warmed) return;
    this.warming = true;
    const win = this.ensureResolverWindow();
    win
      .loadURL('https://music.youtube.com/', { userAgent: CHROME_UA })
      .then(() => {
        this.warmed = true;
      })
      .catch(() => {})
      .finally(() => {
        this.warming = false;
      });
  }

  getCachedFullStream(videoId: string): CapturedFullStream | null {
    const item = this.fullCache.get(videoId);
    if (!item) return null;
    // Cached googlevideo pot URLs stay valid for hours; refresh after 3h
    if (Date.now() - item.capturedAt > 3 * 60 * 60 * 1000) {
      this.fullCache.delete(videoId);
      return null;
    }
    return item;
  }

  /**
   * Captures a genuine full-length googlevideo audio URL (with valid PO-token & n-param)
   * from our warm hidden Chromium YouTube Music session so playback NEVER stops at 1 MiB (~57s).
   */
  resolveFullTrackStream(
    videoId: string,
    preferredItag?: number,
    expectedClen?: number | null
  ): Promise<CapturedFullStream | null> {
    if (expectedClen && expectedClen > 0) {
      this.expectedClenMap.set(videoId, expectedClen);
    }
    const cached = this.getCachedFullStream(videoId);
    if (cached) return Promise.resolve(cached);

    const existing = this.inFlight.get(videoId);
    if (existing) return existing;

    const job = this.captureQueue
      .catch(() => {})
      .then(() => this.runCapture(videoId, preferredItag, expectedClen ?? undefined))
      .finally(() => {
        this.inFlight.delete(videoId);
      });

    this.captureQueue = job;
    this.inFlight.set(videoId, job);
    return job;
  }

  private async runCapture(
    videoId: string,
    preferredItag?: number,
    expectedClen?: number
  ): Promise<CapturedFullStream | null> {
    const cached = this.getCachedFullStream(videoId);
    if (cached) return cached;

    const ses = this.getSession();
    const win = this.ensureResolverWindow();
    const winWcId = win.webContents.id;

    return new Promise<CapturedFullStream | null>((resolve) => {
      let settled = false;
      let fallbackCandidate: CapturedFullStream | null = null;
      let kickTimer: NodeJS.Timeout | null = null;

      const finish = async (result: CapturedFullStream | null) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeoutId);
        if (kickTimer) clearInterval(kickTimer);
        if (this.activeCaptureCancel === cancelCapture) this.activeCaptureCancel = null;
        ses.webRequest.onBeforeSendHeaders(null);

        // Immediately pause the hidden player's <video> element so it stops pulling bytes
        if (!win.isDestroyed()) {
          win.webContents
            .executeJavaScript(`(() => { const v = document.querySelector('video'); if (v) { v.pause(); v.removeAttribute('src'); v.load(); } })()`)
            .catch(() => {});
        }
        if (result) {
          this.fullCache.set(videoId, result);
        }
        resolve(result);
      };

      const cancelCapture = () => {
        finish(null);
      };
      this.activeCaptureCancel = cancelCapture;

      const timeoutId = setTimeout(() => {
        finish(fallbackCandidate);
      }, 40000);

      // Periodically nudge muted <video> playback once SPA finishes initial navigation
      kickTimer = setInterval(() => {
        if (settled || win.isDestroyed() || win.webContents.isLoading()) return;
        win.webContents
          .executeJavaScript(
            `(() => {
              const v = document.querySelector('video');
              if (v) { v.muted = true; if (v.paused) v.play().catch(() => {}); }
              const btn = document.querySelector('#play-pause-button, .ytp-large-play-button');
              const t = (btn?.getAttribute('title') || btn?.getAttribute('aria-label') || '').toLowerCase();
              if (btn && (t.includes('play') || t.includes('putar'))) btn.click();
            })()`
          )
          .catch(() => {});
      }, 1500);

      ses.webRequest.onBeforeSendHeaders(
        { urls: ['https://*.googlevideo.com/videoplayback*'] },
        (details, cb) => {
          if (!settled && details.webContentsId === winWcId && details.url.includes('mime=audio')) {
            try {
              const parsed = new URL(details.url);
              const clen = parseInt(parsed.searchParams.get('clen') || '0', 10);
              const itag = parseInt(parsed.searchParams.get('itag') || '0', 10);
              const mimeType = parsed.searchParams.get('mime') || 'audio/webm';

              if (clen > 0) {
                // Verify this audio stream actually belongs to our requested videoId (ignore ads & prefetched next tracks!)
                const validSet = this.validClensByVideo.get(videoId);
                const matchesExpected = Boolean(expectedClen && clen === expectedClen);
                if (validSet && validSet.size > 0 && !validSet.has(clen) && !matchesExpected) {
                  return cb({ requestHeaders: details.requestHeaders });
                }
                if (expectedClen && !matchesExpected && Math.abs(clen - expectedClen) > expectedClen * 0.25) {
                  return cb({ requestHeaders: details.requestHeaders });
                }

                const clean = new URL(details.url);
                clean.searchParams.delete('range');
                clean.searchParams.delete('rn');
                clean.searchParams.delete('rbuf');
                clean.searchParams.delete('ump');
                clean.searchParams.delete('srfvp');
                clean.searchParams.delete('alr');

                const entry: CapturedFullStream = {
                  videoId,
                  baseUrl: clean.toString(),
                  itag,
                  mimeType,
                  contentLength: clen,
                  userAgent: details.requestHeaders['User-Agent'] || CHROME_UA,
                  origin: 'https://music.youtube.com',
                  referer: 'https://music.youtube.com/',
                  cookieHeader: details.requestHeaders.Cookie || '',
                  capturedAt: Date.now(),
                };

                // Prefer exact matching contentLength/itag or WebM Opus immediately
                if (matchesExpected || !preferredItag || itag === preferredItag || mimeType.includes('webm')) {
                  finish(entry);
                } else {
                  fallbackCandidate = entry;
                }
              }
            } catch {
              // Ignore malformed URL
            }
          }
          cb({ requestHeaders: details.requestHeaders });
        }
      );

      const watchUrl = `https://music.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
      win
        .loadURL(watchUrl, { userAgent: CHROME_UA })
        .then(() => {
          this.warmed = true;
        })
        .catch((err: { code?: string; errno?: number; message?: string }) => {
          const msg = String(err?.message ?? '');
          if (err?.code === 'ERR_ABORTED' || err?.errno === -3 || msg.includes('(-3)')) {
            return;
          }
          finish(fallbackCandidate);
        });
    });
  }

  destroy(): void {
    this.activeCaptureCancel?.();
    this.activeCaptureCancel = null;
    this.warming = false;
    this.warmed = false;
    if (this.loginWin && !this.loginWin.isDestroyed()) {
      this.loginWin.destroy();
    }
    this.loginWin = null;
    if (this.resolverWin && !this.resolverWin.isDestroyed()) {
      try {
        if (this.resolverWin.webContents.debugger.isAttached()) {
          this.resolverWin.webContents.debugger.detach();
        }
      } catch {}
      this.resolverWin.destroy();
    }
    this.resolverWin = null;
  }
}

export const ytSession = new YtMusicSession();
