import fs from 'node:fs';
import path from 'node:path';
import type { PublishConfig } from '../shared/types';

const DEFAULT_CONFIG: PublishConfig = {
  googleOAuthClientId: '',
  googleOAuthClientSecret: '',
  githubOwner: '',
  githubRepo: 'AuvaDesk',
};

export class PublishConfigManager {
  private localPath: string;
  private bundledPath: string;

  constructor(userDataDir: string, resourcesDir: string) {
    this.localPath = path.join(userDataDir, 'publish-config.local.json');
    this.bundledPath = path.join(resourcesDir, 'publish-config.json');
  }

  private readJsonSafe(filePath: string): Partial<PublishConfig> {
    try {
      if (!fs.existsSync(filePath)) return {};
      return JSON.parse(fs.readFileSync(filePath, 'utf8')) as Partial<PublishConfig>;
    } catch {
      return {};
    }
  }

  getConfig(): PublishConfig {
    const bundled = this.readJsonSafe(this.bundledPath);
    const local = this.readJsonSafe(this.localPath);

    const pick = (envVal: string | undefined, localVal: string | undefined, bundledVal: string | undefined, fallback: string) =>
      (envVal && envVal.trim()) || (localVal && localVal.trim()) || (bundledVal && bundledVal.trim()) || fallback;

    return {
      googleOAuthClientId: pick(
        process.env.AUVA_GOOGLE_CLIENT_ID,
        local.googleOAuthClientId,
        bundled.googleOAuthClientId,
        DEFAULT_CONFIG.googleOAuthClientId
      ),
      googleOAuthClientSecret: pick(
        process.env.AUVA_GOOGLE_CLIENT_SECRET,
        local.googleOAuthClientSecret,
        bundled.googleOAuthClientSecret,
        DEFAULT_CONFIG.googleOAuthClientSecret
      ),
      githubOwner: pick(
        process.env.AUVA_GITHUB_OWNER,
        local.githubOwner,
        bundled.githubOwner,
        DEFAULT_CONFIG.githubOwner
      ),
      githubRepo: pick(
        process.env.AUVA_GITHUB_REPO,
        local.githubRepo,
        bundled.githubRepo,
        DEFAULT_CONFIG.githubRepo
      ),
    };
  }

  saveLocalOverride(patch: Partial<PublishConfig>): PublishConfig {
    const existing = this.readJsonSafe(this.localPath);
    const merged: Partial<PublishConfig> = {
      ...existing,
      ...(patch.googleOAuthClientId !== undefined ? { googleOAuthClientId: patch.googleOAuthClientId.trim() } : {}),
      ...(patch.googleOAuthClientSecret !== undefined
        ? { googleOAuthClientSecret: patch.googleOAuthClientSecret.trim() }
        : {}),
      ...(patch.githubOwner !== undefined ? { githubOwner: patch.githubOwner.trim() } : {}),
      ...(patch.githubRepo !== undefined ? { githubRepo: patch.githubRepo.trim() } : {}),
    };
    fs.mkdirSync(path.dirname(this.localPath), { recursive: true });
    fs.writeFileSync(this.localPath, JSON.stringify(merged, null, 2), 'utf8');
    return this.getConfig();
  }

  isOAuthConfigured(): boolean {
    const c = this.getConfig();
    return Boolean(c.googleOAuthClientId && !c.googleOAuthClientId.includes('YOUR_'));
  }

  isRepoConfigured(): boolean {
    const c = this.getConfig();
    return Boolean(c.githubOwner && c.githubRepo && !c.githubOwner.includes('YOUR_'));
  }
}
