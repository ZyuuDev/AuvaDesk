import http from 'node:http';
import os from 'node:os';
import type { LiveChatMessage, LiveRoomState, LiveSongRequest, Song } from '../shared/types';

function getLanIp(): string {
  const nets = os.networkInterfaces();
  for (const list of Object.values(nets)) {
    if (!list) continue;
    for (const iface of list) {
      if (iface.family === 'IPv4' && !iface.internal) {
        return iface.address;
      }
    }
  }
  return '127.0.0.1';
}

export class LiveRoomManager {
  private server: http.Server | null = null;
  private pollTimer: NodeJS.Timeout | null = null;
  private onStateCb: ((state: LiveRoomState) => void) | null = null;
  private onSkipApprovedCb: (() => void) | null = null;
  private onRequestApprovedCb: ((song: Song) => void) | null = null;
  private state: LiveRoomState = {
    role: 'idle',
    roomCode: '',
    joinUrl: '',
    hostName: '',
    members: [],
    currentSong: null,
    isPlaying: false,
    positionSec: 0,
    updatedAt: 0,
    messages: [],
    requests: [],
    skipVotes: [],
    allowRequests: true,
    allowVoteSkip: true,
  };
  private guestName = '';

  onStateChanged(cb: (state: LiveRoomState) => void): void {
    this.onStateCb = cb;
  }

  onHostAction(cbs: { onSkip: () => void; onApproveSong: (song: Song) => void }): void {
    this.onSkipApprovedCb = cbs.onSkip;
    this.onRequestApprovedCb = cbs.onApproveSong;
  }

  getState(): LiveRoomState {
    return this.state;
  }

  private emit(): void {
    this.onStateCb?.({
      ...this.state,
      members: [...this.state.members],
      messages: [...this.state.messages],
      requests: [...(this.state.requests ?? [])],
      skipVotes: [...(this.state.skipVotes ?? [])],
    });
  }

  async hostRoom(hostName: string, currentSong: Song | null, isPlaying: boolean, positionSec: number): Promise<LiveRoomState> {
    await this.leaveRoom();
    const code = Math.random().toString(36).slice(2, 10).toUpperCase();
    const displayHost = hostName.trim() || 'Host AuvaDesk';

    return new Promise((resolve, reject) => {
      const srv = http.createServer((req, res) => {
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
        if (req.method === 'OPTIONS') {
          res.writeHead(204);
          res.end();
          return;
        }

        const u = new URL(req.url || '/', 'http://127.0.0.1');
        if (u.searchParams.get('code') !== this.state.roomCode) {
          res.writeHead(403, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Kode room tidak cocok.' }));
          return;
        }

        if (req.method === 'GET' && u.pathname === '/state') {
          const member = u.searchParams.get('name');
          if (member && !this.state.members.includes(member)) {
            this.state.members.push(member);
            this.emit();
          }
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(this.state));
          return;
        }

        const readJsonBody = (cb: (data: Record<string, unknown>) => void) => {
          let body = '';
          req.on('data', (chunk) => {
            body += chunk;
            if (body.length > 32768) req.destroy();
          });
          req.on('end', () => {
            try {
              cb(JSON.parse(body || '{}') as Record<string, unknown>);
            } catch {
              res.writeHead(400);
              res.end();
            }
          });
        };

        if (req.method === 'POST' && u.pathname === '/chat') {
          readJsonBody((parsed) => {
            const txt = String(parsed.text ?? '').trim();
            const sender = String(parsed.sender ?? 'Tamu').trim();
            if (txt) {
              const msg: LiveChatMessage = {
                id: `m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                sender,
                text: txt.slice(0, 300),
                at: Date.now(),
              };
              this.state.messages = [...this.state.messages.slice(-49), msg];
              if (!this.state.members.includes(sender)) this.state.members.push(sender);
              this.emit();
            }
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: true }));
          });
          return;
        }

        if (req.method === 'POST' && u.pathname === '/request') {
          readJsonBody((parsed) => {
            const song = parsed.song as Song | undefined;
            const requester = String(parsed.sender ?? 'Tamu').trim();
            if (song?.id && song?.title && this.state.allowRequests !== false) {
              const reqItem: LiveSongRequest = {
                id: `req_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
                requester,
                song,
                at: Date.now(),
              };
              this.state.requests = [...(this.state.requests ?? []).slice(-19), reqItem];
              this.state.messages = [
                ...this.state.messages.slice(-49),
                { id: `sys_${Date.now()}`, sender: 'AuvaDesk', text: `${requester} meminta "${song.title}"`, at: Date.now() },
              ];
              this.emit();
            }
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: true }));
          });
          return;
        }

        if (req.method === 'POST' && u.pathname === '/vote-skip') {
          readJsonBody((parsed) => {
            const voter = String(parsed.sender ?? 'Tamu').trim();
            const result = this.registerVoteSkip(voter);
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(result));
          });
          return;
        }

        res.writeHead(404);
        res.end();
      });

      srv.on('error', reject);
      srv.listen(0, '0.0.0.0', () => {
        const addr = srv.address();
        const port = typeof addr === 'object' && addr ? addr.port : 0;
        const ip = getLanIp();
        this.server = srv;
        this.state = {
          role: 'host',
          roomCode: code,
          joinUrl: `http://${ip}:${port}?code=${code}`,
          hostName: displayHost,
          members: [displayHost],
          currentSong,
          isPlaying,
          positionSec,
          updatedAt: Date.now(),
          messages: [
            {
              id: `sys_${Date.now()}`,
              sender: 'AuvaDesk',
              text: `Room ${code} dibuka oleh ${displayHost}.`,
              at: Date.now(),
            },
          ],
          requests: [],
          skipVotes: [],
          allowRequests: true,
          allowVoteSkip: true,
        };
        this.emit();
        resolve(this.state);
      });
    });
  }

  private registerVoteSkip(voter: string): { skipped: boolean; votes: number; needed: number } {
    const votes = new Set(this.state.skipVotes ?? []);
    votes.add(voter);
    const needed = Math.max(1, Math.ceil(this.state.members.length / 2));
    this.state.skipVotes = Array.from(votes);
    if (votes.size >= needed) {
      this.state.skipVotes = [];
      this.state.messages = [
        ...this.state.messages.slice(-49),
        { id: `sys_${Date.now()}`, sender: 'AuvaDesk', text: 'Vote lewati lagu terpenuhi!', at: Date.now() },
      ];
      this.emit();
      this.onSkipApprovedCb?.();
      return { skipped: true, votes: votes.size, needed };
    }
    this.emit();
    return { skipped: false, votes: votes.size, needed };
  }

  updateHostPlayback(song: Song | null, isPlaying: boolean, positionSec: number): void {
    if (this.state.role !== 'host') return;
    if (song?.id !== this.state.currentSong?.id) {
      this.state.skipVotes = [];
    }
    this.state.currentSong = song;
    this.state.isPlaying = isPlaying;
    this.state.positionSec = positionSec;
    this.state.updatedAt = Date.now();
    this.emit();
  }

  async requestSong(song: Song): Promise<{ ok: boolean; error?: string }> {
    if (this.state.role === 'host') {
      const item: LiveSongRequest = {
        id: `req_${Date.now()}`,
        requester: this.state.hostName,
        song,
        at: Date.now(),
      };
      this.state.requests = [...(this.state.requests ?? []), item];
      this.emit();
      return { ok: true };
    }
    if (this.state.role === 'guest' && this.state.joinUrl) {
      try {
        const u = new URL(this.state.joinUrl);
        await fetch(`${u.protocol}//${u.host}/request?code=${encodeURIComponent(this.state.roomCode)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sender: this.guestName, song }),
        });
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Gagal mengirim permintaan.' };
      }
    }
    return { ok: false, error: 'Belum terhubung ke ruang Dengar Bersama.' };
  }

  approveRequest(requestId: string): void {
    if (this.state.role !== 'host') return;
    const reqItem = (this.state.requests ?? []).find((r) => r.id === requestId);
    if (!reqItem) return;
    this.state.requests = (this.state.requests ?? []).filter((r) => r.id !== requestId);
    this.state.messages = [
      ...this.state.messages.slice(-49),
      { id: `sys_${Date.now()}`, sender: 'AuvaDesk', text: `Permintaan "${reqItem.song.title}" ditambahkan ke antrean.`, at: Date.now() },
    ];
    this.emit();
    this.onRequestApprovedCb?.(reqItem.song);
  }

  dismissRequest(requestId: string): void {
    if (this.state.role !== 'host') return;
    this.state.requests = (this.state.requests ?? []).filter((r) => r.id !== requestId);
    this.emit();
  }

  async voteSkip(): Promise<{ skipped: boolean; votes: number; needed: number }> {
    if (this.state.role === 'host') {
      return this.registerVoteSkip(this.state.hostName);
    }
    if (this.state.role === 'guest' && this.state.joinUrl) {
      try {
        const u = new URL(this.state.joinUrl);
        const res = await fetch(`${u.protocol}//${u.host}/vote-skip?code=${encodeURIComponent(this.state.roomCode)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sender: this.guestName }),
        });
        if (res.ok) return (await res.json()) as { skipped: boolean; votes: number; needed: number };
      } catch {}
    }
    return { skipped: false, votes: 0, needed: 1 };
  }

  pinMessage(messageId: string): void {
    if (this.state.role !== 'host') return;
    this.state.messages = this.state.messages.map((m) => ({
      ...m,
      pinned: m.id === messageId ? !m.pinned : false,
    }));
    this.emit();
  }

  regenerateCode(): LiveRoomState {
    if (this.state.role !== 'host') return this.state;
    const newCode = Math.random().toString(36).slice(2, 10).toUpperCase();
    const u = new URL(this.state.joinUrl);
    u.searchParams.set('code', newCode);
    this.state.roomCode = newCode;
    this.state.joinUrl = u.toString();
    this.emit();
    return this.state;
  }

  async joinRoom(joinUrl: string, guestName: string): Promise<{ ok: boolean; state?: LiveRoomState; error?: string }> {
    await this.leaveRoom();
    try {
      const parsed = new URL(joinUrl.trim());
      const code = parsed.searchParams.get('code') || '';
      if (!code) return { ok: false, error: 'Tautan room harus menyertakan parameter ?code=...' };
      const baseOrigin = `${parsed.protocol}//${parsed.host}`;
      this.guestName = guestName.trim() || 'Pendengar';

      const fetchState = async (): Promise<LiveRoomState> => {
        const res = await fetch(
          `${baseOrigin}/state?code=${encodeURIComponent(code)}&name=${encodeURIComponent(this.guestName)}`,
          { signal: AbortSignal.timeout(5000) }
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const remote = (await res.json()) as LiveRoomState;
        return { ...remote, role: 'guest', joinUrl: `${baseOrigin}?code=${code}` };
      };

      const initial = await fetchState();
      this.state = initial;
      this.emit();

      this.pollTimer = setInterval(async () => {
        try {
          const next = await fetchState();
          this.state = next;
          this.emit();
        } catch {}
      }, 2000);

      return { ok: true, state: this.state };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Gagal terhubung ke room Dengar Bersama.' };
    }
  }

  async sendChat(text: string): Promise<void> {
    const clean = text.trim();
    if (!clean) return;
    if (this.state.role === 'host') {
      this.state.messages = [
        ...this.state.messages.slice(-49),
        { id: `m_${Date.now()}`, sender: this.state.hostName, text: clean.slice(0, 300), at: Date.now() },
      ];
      this.emit();
      return;
    }
    if (this.state.role === 'guest' && this.state.joinUrl) {
      try {
        const u = new URL(this.state.joinUrl);
        await fetch(`${u.protocol}//${u.host}/chat?code=${encodeURIComponent(this.state.roomCode)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sender: this.guestName, text: clean }),
        });
      } catch {}
    }
  }

  async leaveRoom(): Promise<LiveRoomState> {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    if (this.server) {
      try {
        this.server.close();
        this.server.closeAllConnections?.();
      } catch {}
      this.server = null;
    }
    this.state = {
      role: 'idle',
      roomCode: '',
      joinUrl: '',
      hostName: '',
      members: [],
      currentSong: null,
      isPlaying: false,
      positionSec: 0,
      updatedAt: 0,
      messages: [],
      requests: [],
      skipVotes: [],
      allowRequests: true,
      allowVoteSkip: true,
    };
    this.emit();
    return this.state;
  }
}

export const liveRoom = new LiveRoomManager();
