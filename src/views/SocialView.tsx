import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { IconArrowUp, IconPin, IconPlay, IconRefresh } from '../components/Icons';

export function SocialView() {
  const {
    settings,
    currentSong,
    isPlaying,
    currentTime,
    liveState,
    setLiveState,
    showToast,
  } = useApp();

  const isId = settings.language === 'id';
  const [joinInput, setJoinInput] = useState('');
  const [chatText, setChatText] = useState('');
  const [reqQuery, setReqQuery] = useState('');
  const [busy, setBusy] = useState(false);

  const hostName = settings.profileName || 'Pengguna AuvaDesk';

  const handleHostRoom = async () => {
    setBusy(true);
    try {
      const st = await window.auva.hostLiveRoom(hostName, currentSong, isPlaying, currentTime);
      setLiveState(st);
      showToast(isId ? `Ruang aktif: ${st.roomCode}` : `Room live: ${st.roomCode}`);
    } finally {
      setBusy(false);
    }
  };

  const handleJoinRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinInput.trim()) return;
    setBusy(true);
    try {
      const res = await window.auva.joinLiveRoom(joinInput.trim(), hostName);
      if (res.ok && res.state) {
        setLiveState(res.state);
        setJoinInput('');
        showToast(isId ? 'Berhasil bergabung ke ruang!' : 'Joined room!');
      } else {
        showToast(res.error || 'Ruang tidak ditemukan.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatText.trim()) return;
    await window.auva.sendLiveChat(chatText.trim());
    setChatText('');
  };

  const handleRequestSong = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reqQuery.trim()) return;
    const sr = await window.auva.searchMusic(reqQuery.trim());
    if (sr.songs[0]) {
      const res = await window.auva.requestLiveSong(sr.songs[0]);
      if (res.ok) {
        showToast(`Meminta: ${sr.songs[0].title}`);
        setReqQuery('');
      } else if (res.error) showToast(res.error);
    } else {
      showToast('Lagu tidak ditemukan.');
    }
  };

  const inRoom = liveState.role !== 'idle';

  return (
    <div className="page-stack">
      {/* CLEAN HEADER MATCHING ref_04_sosial.png (NO 3-tab clutter!) */}
      <h1 className="display-title">{isId ? 'Dengar Bersama' : 'Listen Together'}</h1>

      {/* MAIN 2-COLUMN LAYOUT: Left Rooms + Right Floating Translucent Liquid Glass Chat */}
      <div className="social-live-layout">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {/* Top controls: solid white "Buat ruang" + frosted "Kode atau tautan ruang" */}
          <form className="form-row" onSubmit={handleJoinRoom}>
            {inRoom ? (
              <button
                type="button"
                className="btn-primary"
                onClick={async () => {
                  const st = await window.auva.leaveLiveRoom();
                  setLiveState(st);
                  showToast('Keluar dari ruang.');
                }}
              >
                {liveState.role === 'host' ? 'Akhiri ruang' : 'Keluar ruang'}
              </button>
            ) : (
              <button type="button" className="btn-primary" disabled={busy} onClick={handleHostRoom}>
                Buat ruang
              </button>
            )}

            <input
              type="text"
              className="text-input"
              style={{ width: 280 }}
              value={joinInput}
              onChange={(e) => setJoinInput(e.target.value)}
              placeholder="Kode atau tautan ruang"
            />
            {joinInput.trim() && (
              <button type="submit" className="btn-secondary" disabled={busy}>
                Gabung
              </button>
            )}
          </form>

          {/* Active room section header */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, fontWeight: 700 }}>
            <span>Ruang aktif</span>
            <span style={{ color: 'var(--ink-muted)', fontWeight: 500 }}>
              {inRoom ? '1 ruang' : 'LAN lokal'}
            </span>
            <button type="button" className="icon-btn" style={{ width: 26, height: 26 }} onClick={() => window.auva.getLiveState().then(setLiveState)} title="Segarkan">
              <IconRefresh size={14} />
            </button>
          </div>

          {/* Room Cards Grid (exact ref_04_sosial.png style!) */}
          <div className="room-grid">
            {inRoom ? (
              <div className="room-card" style={{ gridColumn: '1 / -1' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 16, flexWrap: 'wrap' }}>
                  <div>
                    <div style={{ fontSize: 12, color: '#74c0f5', fontWeight: 700 }}>
                      {liveState.role === 'host' ? 'Host ruang aktif' : 'Tergabung di ruang'} · Kode {liveState.roomCode}
                    </div>
                    <div style={{ fontFamily: 'var(--font-display)', fontSize: 28, fontWeight: 800, marginTop: 2 }}>
                      {liveState.currentSong?.title || currentSong?.title || 'Menunggu lagu diputar'}
                    </div>
                    <div style={{ fontSize: 13.5, color: 'var(--ink-muted)' }}>
                      {liveState.currentSong?.artistNames || currentSong?.artistNames || 'Putar lagu untuk menyinkronkan ke semua anggota'}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8, fontSize: 12.5 }}>
                      <span style={{ width: 8, height: 8, borderRadius: 99, background: '#4ade80' }} />
                      <span>{liveState.members.length} mendengarkan</span>
                      {liveState.joinUrl && (
                        <button
                          type="button"
                          className="preset-chip"
                          style={{ padding: '3px 10px', fontSize: 11.5 }}
                          onClick={() => navigator.clipboard.writeText(liveState.joinUrl).then(() => showToast('Tautan ruang disalin.'))}
                        >
                          Salin tautan: {liveState.joinUrl}
                        </button>
                      )}
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={async () => {
                        const r = await window.auva.voteSkipLiveSong();
                        showToast(r.skipped ? 'Lagu dilewati!' : `Vote lewati: ${r.votes}/${r.needed}`);
                      }}
                    >
                      Vote lewati
                    </button>
                    {liveState.role === 'host' && (
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={async () => {
                          const st = await window.auva.regenerateLiveRoomCode();
                          setLiveState(st);
                          showToast(`Kode baru: ${st.roomCode}`);
                        }}
                      >
                        Ganti kode
                      </button>
                    )}
                  </div>
                </div>

                {/* Song Request Box inside active room */}
                <form className="form-row" style={{ marginTop: 14 }} onSubmit={handleRequestSong}>
                  <input
                    type="text"
                    className="text-input"
                    style={{ flex: 1, height: 36 }}
                    value={reqQuery}
                    onChange={(e) => setReqQuery(e.target.value)}
                    placeholder="Minta lagu di ruang ini..."
                  />
                  <button type="submit" className="btn-primary" style={{ minHeight: 36, padding: '0 16px', fontSize: 13 }}>
                    Minta lagu
                  </button>
                </form>

                {liveState.requests && liveState.requests.length > 0 && (
                  <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink-muted)' }}>Permintaan lagu ({liveState.requests.length})</div>
                    {liveState.requests.map((rq) => (
                      <div key={rq.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', borderRadius: 12, background: 'rgba(255,255,255,0.08)' }}>
                        <span style={{ fontSize: 13 }}><strong>{rq.song.title}</strong> · dari {rq.requester}</span>
                        {liveState.role === 'host' && (
                          <div style={{ display: 'flex', gap: 6 }}>
                            <button type="button" className="btn-primary" style={{ minHeight: 28, padding: '0 12px', fontSize: 12 }} onClick={() => window.auva.approveLiveRequest(rq.id)}>Tambah</button>
                            <button type="button" className="btn-secondary" style={{ minHeight: 28, padding: '0 10px', fontSize: 12 }} onClick={() => window.auva.dismissLiveRequest(rq.id)}>Tolak</button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="room-card" style={{ gridColumn: '1 / -1', minHeight: 210 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 16, flexWrap: 'wrap' }}>
                  <div>
                    <div style={{ fontFamily: 'var(--font-display)', fontSize: 26, fontWeight: 800 }}>
                      Mulai ruang dengar bersama
                    </div>
                    <div style={{ fontSize: 13.5, color: 'var(--ink-muted)', marginTop: 4 }}>
                      {currentSong
                        ? `Sedang memutar: ${currentSong.title} - ${currentSong.artistNames}`
                        : 'Dengarkan musik bersama teman di jaringan Wi-Fi / LAN secara real-time.'}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 8, fontSize: 12.5, color: 'var(--ink-muted)' }}>
                      <span style={{ width: 8, height: 8, borderRadius: 99, background: '#4ade80' }} />
                      Sinkronisasi putar, permintaan lagu, vote skip, dan obrolan langsung.
                    </div>
                  </div>
                  <button type="button" className="btn-primary" disabled={busy} onClick={handleHostRoom}>
                    <IconPlay size={15} /> Buat ruang
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT FLOATING TRANSLUCENT LIQUID GLASS CHAT PANEL (ref_04_sosial.png!) */}
        <aside className="floating-chat-card liquid-glass">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 className="section-title" style={{ fontSize: 20 }}>Obrolan ruang</h2>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: 'var(--ink-muted)', fontWeight: 600 }}>
              <span style={{ width: 7, height: 7, borderRadius: 99, background: '#4ade80' }} />
              {inRoom ? `${liveState.members.length} online` : 'Siap'}
            </span>
          </div>

          <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }}>
            {liveState.messages.length === 0 ? (
              <p className="setting-desc" style={{ lineHeight: 1.6 }}>
                Buat ruang atau tempel kode tautan teman untuk mulai mengobrol sambil mendengarkan musik bersama.
              </p>
            ) : (
              liveState.messages.map((msg) => (
                <div
                  key={msg.id}
                  style={{
                    padding: '10px 14px',
                    borderRadius: 16,
                    background: msg.pinned ? 'rgba(116, 192, 245, 0.16)' : 'rgba(255, 255, 255, 0.08)',
                    border: msg.pinned ? '1px solid rgba(116, 192, 245, 0.35)' : '1px solid rgba(255, 255, 255, 0.08)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 3 }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: '#74c0f5' }}>{msg.sender}</span>
                    {liveState.role === 'host' && (
                      <button type="button" className="icon-btn" style={{ width: 22, height: 22 }} onClick={() => window.auva.pinLiveChatMessage(msg.id)} title="Sematkan">
                        <IconPin size={12} filled={msg.pinned} />
                      </button>
                    )}
                  </div>
                  <div style={{ fontSize: 13.5, lineHeight: 1.4 }}>{msg.text}</div>
                </div>
              ))
            )}
          </div>

          <form className="form-row" onSubmit={handleSendChat} style={{ marginTop: 'auto' }}>
            <input
              type="text"
              className="text-input"
              style={{ flex: 1 }}
              value={chatText}
              onChange={(e) => setChatText(e.target.value)}
              disabled={!inRoom}
              placeholder="Tulis pesan"
            />
            <button
              type="submit"
              className="btn-circle-glass"
              style={{ width: 40, height: 40 }}
              disabled={!inRoom || !chatText.trim()}
              aria-label="Kirim pesan"
            >
              <IconArrowUp size={17} />
            </button>
          </form>
        </aside>
      </div>
    </div>
  );
}
