import http from 'node:http';
import os from 'node:os';
import type { LiveChatMessage, LiveRoomState, Song } from '../shared/types';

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
  };
  private guestName = '';

  onStateChanged(cb: (state: LiveRoomState) => void): void {
    this.onStateCb = cb;
  }

  getState(): LiveRoomState {
    return this.state;
  }

  private emit(): void {
    this.onStateCb?.({ ...this.state, members: [...this.state.members], messages: [...this.state.messages] });
  }

  async hostRoom(hostName: string, currentSong: Song | null, isPlaying: boolean, positionSec: number): Promise<LiveRoomState> {
    await this.leaveRoom();
    const code = Math.random().toString(36).slice(2, 8).toUpperCase();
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

        if (req.method === 'POST' && u.pathname === '/chat') {
          let body = '';
          req.on('data', (chunk) => {
            body += chunk;
            if (body.length > 8192) req.destroy();
          });
          req.on('end', () => {
            try {
              const parsed = JSON.parse(body) as { sender?: string; text?: string };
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
            } catch {
              res.writeHead(400);
              res.end();
            }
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
        };
        this.emit();
        resolve(this.state);
      });
    });
  }

  updateHostPlayback(song: Song | null, isPlaying: boolean, positionSec: number): void {
    if (this.state.role !== 'host') return;
    this.state.currentSong = song;
    this.state.isPlaying = isPlaying;
    this.state.positionSec = positionSec;
    this.state.updatedAt = Date.now();
    this.emit();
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
        } catch {
          // Keep last known state during transient LAN hiccup
        }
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
    };
    this.emit();
    return this.state;
  }
}

export const liveRoom = new LiveRoomManager();
