import React, { useEffect, useState } from 'react';
import type { ShelfItem, Song } from '@shared/types';
import { useApp } from '../context/AppContext';
import { IconDownload, IconHeart, IconNote, IconPlay, IconQueue, IconShuffle } from '../components/Icons';
import { TrackRow } from '../components/TrackRow';

export function ArtistDetailView() {
  const { activeArtist, settings, playSong, toggleShuffle, addToQueue, openAlbum, openArtist } = useApp();
  const isId = settings.language === 'id';
  const [loading, setLoading] = useState(true);
  const [songs, setSongs] = useState<Song[]>([]);
  const [albums, setAlbums] = useState<ShelfItem[]>([]);
  const [related, setRelated] = useState<ShelfItem[]>([]);
  const [discogTab, setDiscogTab] = useState<'all' | 'album' | 'single'>('all');

  useEffect(() => {
    if (!activeArtist?.name) return;
    let cancelled = false;
    setLoading(true);
    window.auva.searchMusic(activeArtist.name).then((sr) => {
      if (cancelled) return;
      setSongs(sr.songs);
      setAlbums(sr.albums);
      setRelated(sr.artists.filter((a) => a.title.toLowerCase() !== activeArtist.name.toLowerCase()).slice(0, 8));
      setLoading(false);
    }).catch(() => {
      if (!cancelled) setLoading(false);
    });
    return () => { cancelled = true; };
  }, [activeArtist?.name]);

  if (!activeArtist) return null;
  const heroArt = activeArtist.thumbnailUrl || songs[0]?.thumbnailUrl || null;

  return (
    <div className="page-stack">
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 24, flexWrap: 'wrap', paddingTop: 10 }}>
        {heroArt ? (
          <img src={heroArt} alt="" style={{ width: 176, height: 176, borderRadius: '50%', objectFit: 'cover', boxShadow: '0 20px 50px rgba(0,0,0,0.55)' }} />
        ) : (
          <div style={{ width: 176, height: 176, borderRadius: '50%', background: 'var(--surface)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 54, fontWeight: 800 }}>
            {activeArtist.name[0]?.toUpperCase()}
          </div>
        )}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <span style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--accent-text)' }}>{isId ? 'Artis' : 'Artist'}</span>
          <h1 className="display-title" style={{ fontSize: 'clamp(44px, 5.2vw, 68px)' }}>{activeArtist.name}</h1>
          <div className="home-hero-actions">
            <button type="button" className="btn-primary" disabled={songs.length === 0} onClick={() => songs[0] && playSong(songs[0], songs)}>
              <IconPlay size={16} /> {isId ? 'Putar' : 'Play'}
            </button>
            <button
              type="button"
              className="btn-circle-glass"
              disabled={songs.length === 0}
              onClick={() => {
                toggleShuffle();
                if (songs[0]) playSong(songs[0], songs);
              }}
            >
              <IconShuffle size={17} />
            </button>
            <button type="button" className="btn-circle-glass" onClick={() => songs.slice(0, 10).forEach((s) => addToQueue(s))}>
              <IconQueue size={17} />
            </button>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="state-box"><p className="state-body">{isId ? 'Memuat halaman artis...' : 'Loading artist...'}</p></div>
      ) : (
        <>
          <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <h2 className="section-title">{isId ? 'Lagu populer' : 'Popular songs'}</h2>
            <div className="track-list">
              {songs.slice(0, 10).map((s, idx) => (
                <TrackRow key={s.id} song={s} index={idx} queueContext={songs} midText={s.albumTitle || ''} />
              ))}
            </div>
          </section>

          {albums.length > 0 && (
            <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                <h2 className="section-title">{isId ? 'Diskografi' : 'Discography'}</h2>
                <div className="tab-bar">
                  {([['all', 'Semua'], ['album', 'Album'], ['single', 'Single']] as const).map(([k, lbl]) => (
                    <button key={k} type="button" className={`tab-btn${discogTab === k ? ' active' : ''}`} onClick={() => setDiscogTab(k)}>
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
              <div className="shelf-scroll">
                {albums
                  .filter((al) => {
                    const sub = `${al.subtitle} ${al.title}`.toLowerCase();
                    if (discogTab === 'all') return true;
                    if (discogTab === 'single') return sub.includes('single') || /\bep\b/.test(sub);
                    return !sub.includes('single');
                  })
                  .map((al) => (
                  <button
                    key={al.id}
                    type="button"
                    className="media-card"
                    onClick={async () => {
                      if (al.browseId) {
                        const col = await window.auva.getCollectionTracks(al.browseId);
                        openAlbum({ title: col.title || al.title, artist: activeArtist.name, thumbnailUrl: col.thumbnailUrl || al.thumbnailUrl, songs: col.songs });
                      }
                    }}
                  >
                    {al.thumbnailUrl ? <img className="media-card-art" src={al.thumbnailUrl} alt="" /> : <div className="media-card-art" />}
                    <div className="media-card-title">{al.title}</div>
                    <div className="media-card-sub">{al.subtitle}</div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {related.length > 0 && (
            <section style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <h2 className="section-title">{isId ? 'Artis serupa' : 'Related artists'}</h2>
              <div className="artist-circle-row">
                {related.map((ar) => (
                  <button
                    key={ar.id}
                    type="button"
                    className="artist-circle-card"
                    onClick={() => openArtist({ name: ar.title, id: ar.browseId, thumbnailUrl: ar.thumbnailUrl })}
                  >
                    {ar.thumbnailUrl ? <img className="artist-circle-img" src={ar.thumbnailUrl} alt="" /> : <div className="artist-circle-img" />}
                    <div style={{ fontWeight: 700, fontSize: 14 }}>{ar.title}</div>
                  </button>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}

export function AlbumDetailView() {
  const { activeAlbum, settings, playSong, toggleShuffle, addToQueue, downloadSong, refreshLibrary, showToast, openArtist } = useApp();
  const isId = settings.language === 'id';
  const [songs, setSongs] = useState<Song[]>(activeAlbum?.songs ?? []);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!activeAlbum) return;
    if (activeAlbum.songs && activeAlbum.songs.length > 0) {
      setSongs(activeAlbum.songs);
      return;
    }
    setLoading(true);
    window.auva.searchMusic(`${activeAlbum.title} ${activeAlbum.artist}`).then((sr) => {
      setSongs(sr.songs);
      setLoading(false);
    }).catch(() => setLoading(false));
  }, [activeAlbum]);

  if (!activeAlbum) return null;

  return (
    <div className="page-stack">
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 26, flexWrap: 'wrap', paddingTop: 8 }}>
        {activeAlbum.thumbnailUrl ? (
          <img src={activeAlbum.thumbnailUrl} alt="" style={{ width: 204, height: 204, borderRadius: 24, objectFit: 'cover', boxShadow: '0 22px 52px rgba(0,0,0,0.55)' }} />
        ) : (
          <div style={{ width: 204, height: 204, borderRadius: 24, background: 'var(--surface)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <IconNote size={48} />
          </div>
        )}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <span style={{ color: 'var(--accent-coral)', fontWeight: 700, fontSize: 13.5 }}>Album</span>
          <h1 className="display-title" style={{ fontSize: 'clamp(40px, 4.8vw, 62px)' }}>{activeAlbum.title}</h1>
          <button
            type="button"
            style={{ alignSelf: 'flex-start', fontSize: 15, fontWeight: 700, color: 'var(--ink-muted)' }}
            onClick={() => openArtist({ name: activeAlbum.artist.split(/[,&]/)[0].trim(), thumbnailUrl: activeAlbum.thumbnailUrl })}
          >
            {activeAlbum.artist} · {songs.length} {isId ? 'lagu' : 'songs'}
          </button>

          <div className="home-hero-actions">
            <button type="button" className="btn-primary" disabled={songs.length === 0} onClick={() => songs[0] && playSong(songs[0], songs)}>
              <IconPlay size={16} /> {isId ? 'Putar' : 'Play'}
            </button>
            <button type="button" className="btn-circle-glass" onClick={() => { toggleShuffle(); if (songs[0]) playSong(songs[0], songs); }}>
              <IconShuffle size={17} />
            </button>
            <button type="button" className="btn-circle-glass" onClick={() => songs.slice(0, 20).forEach((s) => addToQueue(s))}>
              <IconQueue size={17} />
            </button>
            <button type="button" className="btn-circle-glass" onClick={() => songs[0] && downloadSong(songs[0])}>
              <IconDownload size={17} />
            </button>
            <button
              type="button"
              className="btn-circle-glass"
              onClick={async () => {
                await window.auva.createPlaylist(activeAlbum.title, songs);
                await refreshLibrary();
                showToast(isId ? 'Tersimpan di Pustaka.' : 'Saved to Library.');
              }}
              title="Simpan ke Pustaka"
            >
              <IconHeart size={17} />
            </button>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="state-box"><p className="state-body">{isId ? 'Memuat daftar lagu album...' : 'Loading album...'}</p></div>
      ) : (
        <div className="track-list">
          {songs.map((s, idx) => (
            <TrackRow key={s.id} song={s} index={idx} queueContext={songs} midText={activeAlbum.title} />
          ))}
        </div>
      )}
    </div>
  );
}
