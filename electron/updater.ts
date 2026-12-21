import { app, net } from 'electron';
import { autoUpdater } from 'electron-updater';
import type { UpdateState } from '../shared/types';
import type { PublishConfigManager } from './publishConfig';

function sanitizeNotes(raw: unknown): string | null {
  if (!raw) return null;
  if (typeof raw === 'string') {
    return raw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 600);
  }
  if (Array.isArray(raw)) {
    return raw
      .map((x) => (typeof x === 'object' && x && 'note' in x ? String((x as { note?: string }).note ?? '') : String(x)))
      .join(' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 600);
  }
  return null;
}

function compareSemver(a: string, b: string): number {
  const pa = a.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) > (pb[i] || 0)) return 1;
    if ((pa[i] || 0) < (pb[i] || 0)) return -1;
  }
  return 0;
}

export class AppAutoUpdater {
  private state: UpdateState;
  private listener: ((st: UpdateState) => void) | null = null;
  private wired = false;

  constructor(private configMgr: PublishConfigManager) {
    this.state = {
      status: 'idle',
      currentVersion: app.getVersion(),
      latestVersion: null,
      releaseNotes: null,
      progressPct: 0,
      bytesPerSecond: 0,
      transferred: 0,
      total: 0,
      error: null,
      checkedAt: null,
      isPackaged: app.isPackaged,
      repoConfigured: configMgr.isRepoConfigured(),
    };
  }

  onStateChanged(cb: (st: UpdateState) => void): void {
    this.listener = cb;
  }

  getState(): UpdateState {
    return {
      ...this.state,
      repoConfigured: this.configMgr.isRepoConfigured(),
    };
  }

  private emit(patch: Partial<UpdateState>): void {
    this.state = {
      ...this.state,
      ...patch,
      isPackaged: app.isPackaged,
      repoConfigured: this.configMgr.isRepoConfigured(),
    };
    this.listener?.(this.getState());
  }

  init(autoDownload: boolean): void {
    if (this.wired) {
      autoUpdater.autoDownload = autoDownload;
      return;
    }
    this.wired = true;
    autoUpdater.autoDownload = autoDownload;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.allowPrerelease = false;
    autoUpdater.logger = null;

    if (app.isPackaged) {
      const cfg = this.configMgr.getConfig();
      if (this.configMgr.isRepoConfigured()) {
        try {
          autoUpdater.setFeedURL({
            provider: 'github',
            owner: cfg.githubOwner,
            repo: cfg.githubRepo,
            releaseType: 'release',
          });
        } catch {
          // Use package.json bundled app-update.yml
        }
      }
    }

    autoUpdater.on('checking-for-update', () => {
      this.emit({ status: 'checking', error: null, checkedAt: Date.now() });
    });

    autoUpdater.on('update-available', (info) => {
      this.emit({
        status: 'available',
        latestVersion: info.version,
        releaseNotes: sanitizeNotes(info.releaseNotes),
        progressPct: 0,
        error: null,
        checkedAt: Date.now(),
      });
    });

    autoUpdater.on('update-not-available', (info) => {
      this.emit({
        status: 'not-available',
        latestVersion: info?.version || this.state.currentVersion,
        error: null,
        checkedAt: Date.now(),
      });
    });

    autoUpdater.on('download-progress', (prog) => {
      this.emit({
        status: 'downloading',
        progressPct: Math.round(prog.percent || 0),
        bytesPerSecond: Math.round(prog.bytesPerSecond || 0),
        transferred: prog.transferred || 0,
        total: prog.total || 0,
        error: null,
      });
    });

    autoUpdater.on('update-downloaded', (info) => {
      this.emit({
        status: 'downloaded',
        latestVersion: info.version,
        releaseNotes: sanitizeNotes(info.releaseNotes) ?? this.state.releaseNotes,
        progressPct: 100,
        error: null,
      });
    });

    autoUpdater.on('error', (err) => {
      this.emit({
        status: 'error',
        error: err instanceof Error ? err.message : String(err),
      });
    });
  }

  setAutoDownload(enabled: boolean): void {
    autoUpdater.autoDownload = enabled;
  }

  async checkForUpdates(): Promise<UpdateState> {
    this.emit({ status: 'checking', error: null, checkedAt: Date.now() });

    // In unpacked development runs (`npm start`), electron-updater does not apply binary patches.
    // Still allow checking GitHub Releases API if the repo owner is configured!
    if (!app.isPackaged) {
      const cfg = this.configMgr.getConfig();
      if (!this.configMgr.isRepoConfigured()) {
        this.emit({
          status: 'dev-mode',
          latestVersion: this.state.currentVersion,
          error: null,
        });
        return this.getState();
      }

      try {
        const res = await net.fetch(
          `https://api.github.com/repos/${encodeURIComponent(cfg.githubOwner)}/${encodeURIComponent(cfg.githubRepo)}/releases/latest`,
          {
            headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'AuvaDesk-Updater' },
            signal: AbortSignal.timeout(8000),
          }
        );
        if (res.status === 404) {
          this.emit({ status: 'not-available', latestVersion: this.state.currentVersion, error: null });
          return this.getState();
        }
        if (!res.ok) {
          this.emit({ status: 'error', error: `GitHub API HTTP ${res.status}` });
          return this.getState();
        }
        const rel = (await res.json()) as { tag_name?: string; body?: string };
        const remoteVer = (rel.tag_name || '').replace(/^v/i, '');
        if (remoteVer && compareSemver(remoteVer, this.state.currentVersion) > 0) {
          this.emit({
            status: 'available',
            latestVersion: remoteVer,
            releaseNotes: sanitizeNotes(rel.body),
            error: null,
          });
        } else {
          this.emit({
            status: 'not-available',
            latestVersion: remoteVer || this.state.currentVersion,
            error: null,
          });
        }
        return this.getState();
      } catch (err) {
        this.emit({ status: 'error', error: err instanceof Error ? err.message : 'Gagal memeriksa rilis GitHub.' });
        return this.getState();
      }
    }

    // Packaged app: run full electron-updater check + delta download (.blockmap)
    try {
      const cfg = this.configMgr.getConfig();
      if (this.configMgr.isRepoConfigured()) {
        autoUpdater.setFeedURL({
          provider: 'github',
          owner: cfg.githubOwner,
          repo: cfg.githubRepo,
          releaseType: 'release',
        });
      }
      await autoUpdater.checkForUpdates();
    } catch (err) {
      this.emit({ status: 'error', error: err instanceof Error ? err.message : 'Gagal memeriksa pembaruan.' });
    }
    return this.getState();
  }

  async downloadUpdate(): Promise<UpdateState> {
    if (!app.isPackaged) {
      this.emit({
        status: 'dev-mode',
        error: null,
      });
      return this.getState();
    }
    try {
      await autoUpdater.downloadUpdate();
    } catch (err) {
      this.emit({ status: 'error', error: err instanceof Error ? err.message : 'Gagal mengunduh pembaruan.' });
    }
    return this.getState();
  }

  installNow(): void {
    if (!app.isPackaged) return;
    autoUpdater.quitAndInstall(false, true);
  }
}
