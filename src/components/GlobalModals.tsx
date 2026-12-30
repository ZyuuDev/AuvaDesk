import React, { useEffect, useRef, useState } from 'react';
import type { SleepStopMode } from '@shared/types';
import { useApp } from '../context/AppContext';
import {
  IconBan,
  IconCheck,
  IconClose,
  IconCopy,
  IconDj,
  IconDownload,
  IconHeart,
  IconLyrics,
  IconNote,
  IconPlay,
  IconPlayNext,
  IconPlus,
  IconQueue,
  IconRadio,
  IconTimer,
  IconUser,
} from './Icons';

export function GlobalModals() {
  const {
    settings,
    updateSettings,
    songContextMenu,
    closeSongMenu,
    sleepModalOpen,
    setSleepModalOpen,
    sleepRemainingSec,
    sleepEndOfTrack,
    setSleepTimerMinutes,
    extendSleepTimer,
    lyricCardModal,
    setLyricCardModal,
    likedSet,
    downloadedSet,
    toggleLike,
    playSong,
    playNextInQueue,
    addToQueue,
    startRadioFor,
    setPlaylistPickerSong,
    downloadSong,
    deleteDownload,
    toggleBlockSong,
    openArtist,
    openAlbum,
    openStudioTab,
    showToast,
  } = useApp();

  const isId = settings.language === 'id';

  // Lyric Card generator state (a/j1: Gambar lirik / Kartu lagu)
  const [cardTemplate, setCardTemplate] = useState<'sorot' | 'kutipan' | 'selotip' | 'pemutar'>('sorot');
  const [cardRatio, setCardRatio] = useState<'9:16' | '4:5' | '1:1' | '16:9'>('4:5');
  const [cardBg, setCardBg] = useState<'sampul' | 'hitam' | 'putih'>('sampul');
  const cardCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!lyricCardModal || !cardCanvasRef.current) return;
    const canvas = cardCanvasRef.current;
    const dims: Record<string, [number, number]> = {
      '9:16': [540, 960],
      '4:5': [600, 750],
      '1:1': [640, 640],
      '16:9': [800, 450],
    };
    const [w, h] = dims[cardRatio];
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const drawCard = (img: HTMLImageElement | null) => {
      if (cardBg === 'hitam') {
        ctx.fillStyle = '#0c0e11';
        ctx.fillRect(0, 0, w, h);
      } else if (cardBg === 'putih') {
        ctx.fillStyle = '#f2f3f8';
        ctx.fillRect(0, 0, w, h);
      } else {
        const g = ctx.createLinearGradient(0, 0, w, h);
        g.addColorStop(0, '#16353d');
        g.addColorStop(1, '#090c10');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        if (img) {
          ctx.save();
          ctx.filter = 'blur(36px) saturate(1.4)';
          ctx.globalAlpha = 0.55;
          ctx.drawImage(img, -40, -40, w + 80, h + 80);
          ctx.restore();
          ctx.fillStyle = 'rgba(8, 12, 16, 0.45)';
          ctx.fillRect(0, 0, w, h);
        }
      }

      const dark = cardBg !== 'putih';
      const pad = 44;
      // Glass card inner panel
      ctx.fillStyle = dark ? 'rgba(20, 26, 32, 0.62)' : 'rgba(255, 255, 255, 0.88)';
      ctx.strokeStyle = dark ? 'rgba(255, 255, 255, 0.22)' : 'rgba(21, 24, 27, 0.12)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(pad, pad, w - pad * 2, h - pad * 2, 28);
      ctx.fill();
      ctx.stroke();

      // Header cover + song title
      if (img) {
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(pad + 28, pad + 28, 64, 64, 14);
        ctx.clip();
        ctx.drawImage(img, pad + 28, pad + 28, 64, 64);
        ctx.restore();
      }
      ctx.fillStyle = dark ? '#eff1f5' : '#15181b';
      ctx.font = '800 22px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(lyricCardModal.song.title.slice(0, 32), pad + 108, pad + 56);
      ctx.fillStyle = dark ? '#acafb8' : '#464c52';
      ctx.font = '600 16px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(lyricCardModal.song.artistNames.slice(0, 36), pad + 108, pad + 82);

      // Selected lyrics lines
      const lines = lyricCardModal.lines?.length ? lyricCardModal.lines : [lyricCardModal.song.title];
      ctx.fillStyle = dark ? '#ffffff' : '#15181b';
      ctx.font = cardTemplate === 'kutipan' ? 'italic 700 28px Georgia, serif' : '800 26px "Plus Jakarta Sans", system-ui, sans-serif';
      let y = pad + 158;
      for (const ln of lines.slice(0, 6)) {
        const words = ln.split(' ');
        let cur = '';
        for (const wd of words) {
          const test = cur ? `${cur} ${wd}` : wd;
          if (ctx.measureText(test).width > w - pad * 2 - 64) {
            ctx.fillText(cur, pad + 32, y);
            y += 38;
            cur = wd;
          } else {
            cur = test;
          }
        }
        if (cur) {
          ctx.fillText(cur, pad + 32, y);
          y += 44;
        }
      }

      // Footer AuvaDesk mark
      ctx.fillStyle = dark ? 'rgba(255,255,255,0.52)' : 'rgba(21,24,27,0.48)';
      ctx.font = '700 14px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText('AuvaDesk', pad + 32, h - pad - 24);
    };

    if (lyricCardModal.song.thumbnailUrl) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => drawCard(img);
      img.onerror = () => drawCard(null);
      img.src = lyricCardModal.song.thumbnailUrl;
    } else {
      drawCard(null);
    }
  }, [lyricCardModal, cardTemplate, cardRatio, cardBg]);

  return (
    <>
      {/* 1. SONG CONTEXT MENU (exact a/hm menu items!) */}
      {songContextMenu && (
        <div className="context-menu-backdrop" onClick={closeSongMenu} onContextMenu={(e) => { e.preventDefault(); closeSongMenu(); }}>
          <div
            className="context-menu-glass"
            style={{ left: songContextMenu.x, top: songContextMenu.y }}
            onClick={(e) => e.stopPropagation()}
            role="menu"
          >
            <div style={{ padding: '6px 10px 8px', display: 'flex', alignItems: 'center', gap: 10, borderBottom: '1px solid rgba(255,255,255,0.1)', marginBottom: 4 }}>
              {songContextMenu.song.thumbnailUrl ? (
                <img src={songContextMenu.song.thumbnailUrl} alt="" style={{ width: 34, height: 34, borderRadius: 8, objectFit: 'cover' }} />
              ) : (
                <div style={{ width: 34, height: 34, borderRadius: 8, background: 'rgba(255,255,255,0.08)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><IconNote size={15} /></div>
              )}
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{songContextMenu.song.title}</div>
                <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{songContextMenu.song.artistNames}</div>
              </div>
            </div>

            <button type="button" className="context-menu-item" onClick={() => { playSong(songContextMenu.song); closeSongMenu(); }}>
              <IconPlay size={15} /> {isId ? 'Putar' : 'Play'}
            </button>
            <button type="button" className="context-menu-item" onClick={() => { playNextInQueue(songContextMenu.song); closeSongMenu(); }}>
              <IconPlayNext size={15} /> {isId ? 'Putar setelah ini' : 'Play next'}
            </button>
            <button type="button" className="context-menu-item" onClick={() => { addToQueue(songContextMenu.song); closeSongMenu(); }}>
              <IconQueue size={15} /> {isId ? 'Putar nanti' : 'Add to queue'}
            </button>
            <button type="button" className="context-menu-item" onClick={() => { startRadioFor(songContextMenu.song); closeSongMenu(); }}>
              <IconRadio size={15} /> {isId ? 'Putar lagu serupa' : 'Play similar songs'}
            </button>

            <div className="context-menu-sep" />

            <button type="button" className="context-menu-item" onClick={() => { toggleLike(songContextMenu.song); closeSongMenu(); }}>
              <IconHeart size={15} filled={likedSet.has(songContextMenu.song.id)} />
              {likedSet.has(songContextMenu.song.id) ? (isId ? 'Batal suka' : 'Unlike') : (isId ? 'Suka' : 'Like')}
            </button>
            <button type="button" className="context-menu-item" onClick={() => { setPlaylistPickerSong(songContextMenu.song); closeSongMenu(); }}>
              <IconPlus size={15} /> {isId ? 'Tambahkan ke playlist' : 'Add to playlist'}
            </button>
            <button
              type="button"
              className="context-menu-item"
              onClick={() => {
                setLyricCardModal({ song: songContextMenu.song });
                closeSongMenu();
              }}
            >
              <IconLyrics size={15} /> {isId ? 'Gambar lirik / Kartu lagu' : 'Lyric card'}
            </button>
            <button
              type="button"
              className="context-menu-item"
              onClick={() => {
                playSong(songContextMenu.song);
                openStudioTab('single');
                closeSongMenu();
              }}
            >
              <IconDj size={15} /> {isId ? 'Buka di AuvaDesk Studio' : 'Open in AuvaDesk Studio'}
            </button>

            <div className="context-menu-sep" />

            <button
              type="button"
              className="context-menu-item"
              onClick={() => {
                openArtist({ name: songContextMenu.song.artistNames.split(/[,&]/)[0].trim(), thumbnailUrl: songContextMenu.song.thumbnailUrl });
                closeSongMenu();
              }}
            >
              <IconUser size={15} /> {isId ? 'Buka artis' : 'Go to artist'}
            </button>
            {songContextMenu.song.albumTitle && (
              <button
                type="button"
                className="context-menu-item"
                onClick={() => {
                  openAlbum({
                    title: songContextMenu.song.albumTitle!,
                    artist: songContextMenu.song.artistNames,
                    thumbnailUrl: songContextMenu.song.thumbnailUrl,
                  });
                  closeSongMenu();
                }}
              >
                <IconNote size={15} /> {isId ? 'Buka album' : 'Go to album'}
              </button>
            )}
            {songContextMenu.song.source === 'ytmusic' && (
              <>
                <button
                  type="button"
                  className="context-menu-item"
                  onClick={() => {
                    if (downloadedSet.has(songContextMenu.song.id)) deleteDownload(songContextMenu.song.id);
                    else downloadSong(songContextMenu.song);
                    closeSongMenu();
                  }}
                >
                  {downloadedSet.has(songContextMenu.song.id) ? <IconCheck size={15} /> : <IconDownload size={15} />}
                  {downloadedSet.has(songContextMenu.song.id) ? (isId ? 'Hapus unduhan' : 'Remove download') : (isId ? 'Unduh' : 'Download')}
                </button>
                <button
                  type="button"
                  className="context-menu-item"
                  onClick={async () => {
                    const fmt = settings.downloadCopyFormat || 'm4a';
                    closeSongMenu();
                    const res = await window.auva.saveAudioCopies([songContextMenu.song], fmt);
                    if (res.ok) showToast(isId ? `Disimpan sebagai .${fmt} di ${res.folder}` : `Saved .${fmt} copy.`);
                    else if (res.error) showToast(res.error);
                  }}
                >
                  <IconDownload size={15} /> {isId ? 'Simpan ke perangkat' : 'Save audio copy'}
                </button>
                <button
                  type="button"
                  className="context-menu-item"
                  onClick={() => {
                    toggleBlockSong(songContextMenu.song);
                    closeSongMenu();
                  }}
                >
                  <IconBan size={15} /> {isId ? 'Sembunyikan lagu' : 'Hide song'}
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* 2. SLEEP TIMER & JAM TIDUR MODAL (exact a/tx!) */}
      {sleepModalOpen && (
        <div className="modal-backdrop" onClick={() => setSleepModalOpen(false)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Timer tidur">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <IconTimer size={20} />
                <h3 className="section-title">{isId ? 'Timer tidur' : 'Sleep timer'}</h3>
              </div>
              <button type="button" className="icon-btn" onClick={() => setSleepModalOpen(false)}><IconClose size={18} /></button>
            </div>

            {(sleepRemainingSec != null || sleepEndOfTrack) && (
              <div className="banner-warn">
                <span>
                  {sleepEndOfTrack
                    ? (isId ? 'Berhenti setelah lagu ini.' : 'Stops after this song.')
                    : (isId ? `Berhenti dalam ${Math.ceil((sleepRemainingSec || 0) / 60)} menit.` : `Stops in ${Math.ceil((sleepRemainingSec || 0) / 60)} min.`)}
                </span>
                <div style={{ display: 'flex', gap: 8 }}>
                  {sleepRemainingSec != null && (
                    <button type="button" className="btn-secondary" style={{ minHeight: 30, fontSize: 12 }} onClick={() => extendSleepTimer(5)}>
                      +5 menit
                    </button>
                  )}
                  <button type="button" className="btn-secondary" style={{ minHeight: 30, fontSize: 12 }} onClick={() => setSleepTimerMinutes(null)}>
                    {isId ? 'Matikan timer' : 'Turn off'}
                  </button>
                </div>
              </div>
            )}

            <div>
              <div className="setting-desc" style={{ marginBottom: 8 }}>{isId ? 'Pilih lamanya' : 'Duration'}</div>
              <div className="preset-chips">
                {[10, 15, 30, 45, 60, 90].map((m) => (
                  <button
                    key={m}
                    type="button"
                    className="preset-chip"
                    onClick={() => {
                      setSleepTimerMinutes(m);
                      setSleepModalOpen(false);
                    }}
                  >
                    {m} {isId ? 'menit' : 'min'}
                  </button>
                ))}
                <button
                  type="button"
                  className={`preset-chip${sleepEndOfTrack ? ' active' : ''}`}
                  onClick={() => {
                    setSleepTimerMinutes('end');
                    setSleepModalOpen(false);
                  }}
                >
                  {isId ? 'Setelah lagu ini' : 'End of song'}
                </button>
              </div>
            </div>

            <div>
              <div className="setting-desc" style={{ marginBottom: 8 }}>{isId ? 'Cara berhenti' : 'Stop behavior'}</div>
              <div className="preset-chips">
                {(
                  [
                    ['fade', 'Pudar perlahan'],
                    ['finish_fading', 'Pudar di akhir lagu'],
                    ['finish', 'Setelah lagu selesai'],
                    ['cut', 'Langsung berhenti'],
                  ] as Array<[SleepStopMode, string]>
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    className={`preset-chip${(settings.sleepStopMode || 'fade') === id ? ' active' : ''}`}
                    onClick={() => updateSettings({ sleepStopMode: id })}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="setting-row" style={{ borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: 14 }}>
              <div>
                <div className="setting-label">{isId ? 'Jam tidur terjadwal' : 'Scheduled bedtime'}</div>
                <div className="setting-desc">{isId ? 'Otomatis menghentikan musik pada jam tidur.' : 'Automatically pause at bedtime.'}</div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <input
                  type="time"
                  className="text-input"
                  style={{ height: 34, width: 112 }}
                  value={settings.bedtime?.timeHHMM || '23:00'}
                  onChange={(e) =>
                    updateSettings({
                      bedtime: {
                        enabled: settings.bedtime?.enabled ?? false,
                        timeHHMM: e.target.value,
                        days: settings.bedtime?.days ?? [0, 1, 2, 3, 4, 5, 6],
                        stopMode: settings.sleepStopMode || 'fade',
                      },
                    })
                  }
                />
                <button
                  type="button"
                  className={`toggle-switch${settings.bedtime?.enabled ? ' on' : ''}`}
                  onClick={() =>
                    updateSettings({
                      bedtime: {
                        enabled: !(settings.bedtime?.enabled ?? false),
                        timeHHMM: settings.bedtime?.timeHHMM || '23:00',
                        days: settings.bedtime?.days ?? [0, 1, 2, 3, 4, 5, 6],
                        stopMode: settings.sleepStopMode || 'fade',
                      },
                    })
                  }
                >
                  <span className="toggle-thumb" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 3. GAMBAR LIRIK / KARTU LAGU MODAL (exact a/j1!) */}
      {lyricCardModal && (
        <div className="modal-backdrop" onClick={() => setLyricCardModal(null)}>
          <div className="modal-box" style={{ width: 'min(640px, 95vw)' }} onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Gambar lirik">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <h3 className="section-title">{isId ? 'Gambar lirik' : 'Lyric card'}</h3>
              <button type="button" className="icon-btn" onClick={() => setLyricCardModal(null)}><IconClose size={18} /></button>
            </div>

            <div style={{ display: 'flex', justifyContent: 'center', background: 'rgba(0,0,0,0.3)', borderRadius: 20, padding: 14 }}>
              <canvas ref={cardCanvasRef} style={{ maxHeight: 360, maxWidth: '100%', borderRadius: 16 }} />
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
              <div className="preset-chips">
                {(['sorot', 'kutipan', 'selotip', 'pemutar'] as const).map((t) => (
                  <button key={t} type="button" className={`preset-chip${cardTemplate === t ? ' active' : ''}`} onClick={() => setCardTemplate(t)}>
                    {t.charAt(0).toUpperCase() + t.slice(1)}
                  </button>
                ))}
              </div>
              <div className="preset-chips">
                {(['9:16', '4:5', '1:1', '16:9'] as const).map((r) => (
                  <button key={r} type="button" className={`preset-chip${cardRatio === r ? ' active' : ''}`} onClick={() => setCardRatio(r)}>
                    {r}
                  </button>
                ))}
              </div>
              <div className="preset-chips">
                {(['sampul', 'hitam', 'putih'] as const).map((b) => (
                  <button key={b} type="button" className={`preset-chip${cardBg === b ? ' active' : ''}`} onClick={() => setCardBg(b)}>
                    {b.charAt(0).toUpperCase() + b.slice(1)}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button
                type="button"
                className="btn-secondary"
                onClick={async () => {
                  const c = cardCanvasRef.current;
                  if (!c) return;
                  c.toBlob(async (blob) => {
                    if (!blob) return;
                    try {
                      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
                      showToast(isId ? 'Gambar disalin ke clipboard.' : 'Copied to clipboard.');
                    } catch {
                      showToast(isId ? 'Gagal menyalin gambar.' : 'Copy failed.');
                    }
                  });
                }}
              >
                <IconCopy size={15} /> {isId ? 'Salin gambar' : 'Copy image'}
              </button>
              <button
                type="button"
                className="btn-primary"
                style={{ minHeight: 40 }}
                onClick={async () => {
                  const c = cardCanvasRef.current;
                  if (!c) return;
                  const b64 = c.toDataURL('image/png').split(',')[1];
                  const res = await window.auva.saveExportFile({
                    defaultName: `${lyricCardModal.song.title.replace(/[^\w\s-]/g, '')}-lirik.png`,
                    dataBase64: b64,
                    kind: 'png',
                  });
                  if (res.ok) showToast(isId ? 'Gambar lirik tersimpan.' : 'Lyric card saved.');
                }}
              >
                <IconDownload size={15} /> {isId ? 'Simpan PNG' : 'Save PNG'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
