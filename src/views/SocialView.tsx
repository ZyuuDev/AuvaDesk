import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { ShelfItem, Song, TebakScoreEntry } from '@shared/types';
import { useApp } from '../context/AppContext';
import { IconCheck, IconNote, IconPin, IconPlay, IconUsers } from '../components/Icons';

type SocialTab = 'tebak' | 'live' | 'titik';
type QuizSource = 'all' | 'top' | 'liked' | 'charts';

interface QuizRound {
  answer: Song;
  options: Song[];
}

interface TasteSnapshot {
  v: 1;
  name: string;
  peakHour: number | null;
  totalPlays: number;
  artists: string[];
  songs: Array<{
    id: string;
    title: string;
    artistNames: string;
    thumbnailUrl: string | null;
    durationSec: number | null;
  }>;
}

interface MatchReport {
  friendName: string;
  scorePct: number;
  sharedArtists: string[];
  sharedSongTitles: string[];
  friendPeakHour: number | null;
  myPeakHour: number | null;
  blendSongs: Song[];
}

function encodeTaste(snap: TasteSnapshot): string {
  const json = JSON.stringify(snap);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return `AUVA1:${btoa(bin)}`;
}

function decodeTaste(raw: string): TasteSnapshot | null {
  try {
    const cleaned = raw.trim().replace(/^AUVA1:/i, '');
    const bin = atob(cleaned);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as TasteSnapshot;
    if (!parsed || !Array.isArray(parsed.artists) || !Array.isArray(parsed.songs)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function shelfToSong(item: ShelfItem): Song {
  return {
    id: item.id,
    title: item.title,
    artistNames: item.subtitle,
    artistIds: '',
    albumId: null,
    albumTitle: null,
    durationSec: item.durationSec ?? null,
    thumbnailUrl: item.thumbnailUrl,
    explicit: Boolean(item.explicit),
    isVideo: false,
    likedAt: null,
    addedAt: null,
    source: 'ytmusic',
  };
}

function shuffleArr<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function SocialView() {
  const {
    settings,
    likedSongs,
    allSongs,
    localSongs,
    homeFeed,
    stats,
    currentSong,
    isPlaying,
    currentTime,
    togglePlay,
    playSong,
    ytAccount,
    liveState,
    setLiveState,
    refreshLibrary,
    showToast,
    setActiveTab,
  } = useApp();

  const isId = settings.language === 'id';
  const [tab, setTab] = useState<SocialTab>('live');

  // ---- Tebak Lagu 2.0 state ----
  const [extraPool, setExtraPool] = useState<Song[]>([]);
  const [fetchingPool, setFetchingPool] = useState(false);
  const [clipModeSec, setClipModeSec] = useState<1 | 10>(10);
  const [totalRoundsCfg, setTotalRoundsCfg] = useState<5 | 10>(10);
  const [quizSource, setQuizSource] = useState<QuizSource>('all');
  const [rounds, setRounds] = useState<QuizRound[]>([]);
  const [roundIdx, setRoundIdx] = useState(0);
  const [quizPhase, setQuizPhase] = useState<'idle' | 'loading' | 'playing' | 'answered' | 'done'>('idle');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [answerTimes, setAnswerTimes] = useState<number[]>([]);
  const [timeLeft, setTimeLeft] = useState(10);
  const [quizError, setQuizError] = useState<string | null>(null);
  const [scoreHistory, setScoreHistory] = useState<TebakScoreEntry[]>([]);

  const quizAudioRef = useRef<HTMLAudioElement | null>(null);
  const roundStartRef = useRef<number>(0);
  const timerRef = useRef<number | null>(null);
  const clipStopTimerRef = useRef<number | null>(null);

  // ---- Dengar Bersama 2.0 (LAN Live Room) state ----
  const displayName = ytAccount.name || settings.profileName?.trim() || '';
  const [hostName, setHostName] = useState(displayName || 'Host AuvaDesk');
  const [guestName, setGuestName] = useState(displayName || 'Teman AuvaDesk');
  const [joinUrlInput, setJoinUrlInput] = useState('');
  const [liveBusy, setLiveBusy] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [chatText, setChatText] = useState('');
  const [requestSongId, setRequestSongId] = useState('');

  // ---- Titik Temu state ----
  const [friendCodeInput, setFriendCodeInput] = useState('');
  const [matchReport, setMatchReport] = useState<MatchReport | null>(null);
  const [matchError, setMatchError] = useState<string | null>(null);
  const [creatingBlend, setCreatingBlend] = useState(false);

  useEffect(() => {
    window.auva?.getTebakScores().then(setScoreHistory).catch(() => {});
    window.auva?.getLiveState().then(setLiveState).catch(() => {});
  }, [setLiveState]);

  useEffect(() => {
    const resolved = ytAccount.name || settings.profileName?.trim();
    if (resolved) {
      setHostName((prev) => (prev === 'Host AuvaDesk' ? resolved : prev));
      setGuestName((prev) => (prev === 'Teman AuvaDesk' ? resolved : prev));
    }
  }, [ytAccount.name, settings.profileName]);

  const stopQuizAudio = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (clipStopTimerRef.current) {
      window.clearTimeout(clipStopTimerRef.current);
      clipStopTimerRef.current = null;
    }
    if (quizAudioRef.current) {
      quizAudioRef.current.pause();
      quizAudioRef.current.removeAttribute('src');
    }
  };

  useEffect(() => {
    if (tab !== 'tebak') stopQuizAudio();
    return () => stopQuizAudio();
  }, [tab]);

  const chartSongs = useMemo(() => {
    const out: Song[] = [];
    if (homeFeed) {
      for (const sec of homeFeed.sections) {
        for (const it of sec.items) {
          if (it.kind === 'song') out.push(shelfToSong(it));
        }
      }
    }
    return out;
  }, [homeFeed]);

  const candidatePool = useMemo(() => {
    const map = new Map<string, Song>();
    const push = (s: Song) => {
      if (s.id && s.title && !map.has(s.id)) map.set(s.id, s);
    };
    if (quizSource === 'top') {
      (stats?.topSongs ?? []).forEach((t) => push(t.song));
    } else if (quizSource === 'liked') {
      likedSongs.forEach(push);
    } else if (quizSource === 'charts') {
      chartSongs.forEach(push);
      extraPool.forEach(push);
    } else {
      likedSongs.forEach(push);
      allSongs.forEach(push);
      localSongs.forEach(push);
      extraPool.forEach(push);
      chartSongs.forEach(push);
    }
    return Array.from(map.values());
  }, [quizSource, stats?.topSongs, likedSongs, allSongs, localSongs, extraPool, chartSongs]);

  const loadStarterPool = async () => {
    if (!window.auva) return;
    setFetchingPool(true);
    setQuizError(null);
    try {
      const res = await window.auva.searchMusic(isId ? 'lagu pop indonesia populer' : 'top pop hits');
      if (res.songs.length > 0) {
        setExtraPool(res.songs.slice(0, 20));
      } else {
        setQuizError(res.error || (isId ? 'Tidak dapat mengambil daftar lagu saat ini.' : 'Could not load songs right now.'));
      }
    } finally {
      setFetchingPool(false);
    }
  };

  const playQuizRound = async (roundList: QuizRound[], idx: number) => {
    stopQuizAudio();
    const current = roundList[idx];
    if (!current || !window.auva) return;

    setRoundIdx(idx);
    setSelectedId(null);
    setQuizError(null);
    setQuizPhase('loading');
    setTimeLeft(10);

    if (isPlaying) togglePlay().catch(() => {});

    try {
      const info = await window.auva.resolveStream(current.answer.id, settings.audioQuality);
      if (info.error || !info.url) {
        setQuizError(
          isId
            ? `Stream gagal dimuat untuk ronde ${idx + 1}. Klik lewati untuk lanjut.`
            : `Failed to load clip for round ${idx + 1}. Skip to continue.`
        );
        setQuizPhase('playing');
        roundStartRef.current = Date.now();
        return;
      }

      const audio = quizAudioRef.current ?? new Audio();
      audio.crossOrigin = 'anonymous';
      audio.volume = 0.9;
      quizAudioRef.current = audio;
      audio.src = info.url;
      audio.load();

      await new Promise<void>((resolve) => {
        const onReady = () => {
          audio.removeEventListener('loadedmetadata', onReady);
          resolve();
        };
        audio.addEventListener('loadedmetadata', onReady, { once: true });
        setTimeout(resolve, 4000);
      });

      const dur = Number.isFinite(audio.duration) && audio.duration > 30 ? audio.duration : info.durationSec ?? 120;
      const offset = Math.max(5, Math.min(Math.max(5, dur - 14), 22 + Math.floor(Math.random() * 30)));
      try {
        audio.currentTime = offset;
      } catch {}

      await audio.play();
      setQuizPhase('playing');
      roundStartRef.current = Date.now();

      // In 1-second Hardcore Mode, stop the audio after 1.1s while still allowing user to answer!
      if (clipModeSec === 1) {
        clipStopTimerRef.current = window.setTimeout(() => {
          quizAudioRef.current?.pause();
        }, 1100);
      }

      timerRef.current = window.setInterval(() => {
        setTimeLeft((prev) => {
          if (prev <= 1) {
            stopQuizAudio();
            setQuizPhase('answered');
            setSelectedId('__timeout__');
            setStreak(0);
            setAnswerTimes((t) => [...t, 10]);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } catch (err) {
      setQuizError(err instanceof Error ? err.message : 'Gagal memutar cuplikan audio.');
      setQuizPhase('playing');
      roundStartRef.current = Date.now();
    }
  };

  const startQuiz = async () => {
    if (candidatePool.length < 4) return;
    const shuffled = shuffleArr(candidatePool);
    const total = Math.min(totalRoundsCfg, shuffled.length);
    const built: QuizRound[] = [];
    for (let i = 0; i < total; i++) {
      const answer = shuffled[i];
      const distractors = shuffleArr(candidatePool.filter((s) => s.id !== answer.id)).slice(0, 3);
      built.push({
        answer,
        options: shuffleArr([answer, ...distractors]),
      });
    }
    setRounds(built);
    setScore(0);
    setStreak(0);
    setBestStreak(0);
    setAnswerTimes([]);
    await playQuizRound(built, 0);
  };

  const submitAnswer = (picked: Song) => {
    if (quizPhase !== 'playing' && quizPhase !== 'loading') return;
    stopQuizAudio();
    const rawElapsed = (Date.now() - roundStartRef.current) / 1000;
    const elapsedSec = Math.min(10, Math.max(0.1, rawElapsed));
    const current = rounds[roundIdx];
    const correct = current && picked.id === current.answer.id;

    setSelectedId(picked.id);
    setQuizPhase('answered');
    setAnswerTimes((prev) => [...prev, elapsedSec]);

    if (correct) {
      const nextStreak = streak + 1;
      // Speed bonus (+50 max, anti-guess guard if < 0.3s)
      const speedBonus = rawElapsed < 0.3 ? 0 : Math.max(0, Math.round((1 - elapsedSec / 10) * 50));
      const modeBonus = clipModeSec === 1 ? 50 : 0;
      setScore((s) => s + 100 + speedBonus + modeBonus);
      setStreak(nextStreak);
      setBestStreak((b) => Math.max(b, nextStreak));
    } else {
      setStreak(0);
    }
  };

  const nextRound = async () => {
    if (roundIdx + 1 < rounds.length) {
      await playQuizRound(rounds, roundIdx + 1);
    } else {
      stopQuizAudio();
      setQuizPhase('done');
      const avgSec =
        answerTimes.length > 0 ? Number((answerTimes.reduce((a, b) => a + b, 0) / answerTimes.length).toFixed(1)) : 0;
      if (window.auva) {
        const updated = await window.auva.saveTebakScore({
          score,
          totalRounds: rounds.length,
          bestStreak,
          avgSec,
        });
        setScoreHistory(updated);
      }
    }
  };

  const shareChallengeSummary = () => {
    const txt = isId
      ? `Tantangan Tebak Lagu AuvaDesk (${clipModeSec} detik, ${rounds.length} ronde)! Skor: ${score} pts, Streak terbaik: ${bestStreak}. Coba kalahkan di AuvaDesk!`
      : `AuvaDesk Guess the Song Challenge (${clipModeSec}s mode, ${rounds.length} rounds)! Score: ${score} pts, Best streak: ${bestStreak}. Beat my score!`;
    navigator.clipboard.writeText(txt);
    showToast(isId ? 'Tantangan disalin ke papan klip!' : 'Challenge copied to clipboard!');
  };

  // ---- Dengar Bersama 2.0 handlers ----
  const handleHostRoom = async () => {
    if (!window.auva) return;
    setLiveBusy(true);
    setLiveError(null);
    try {
      const state = await window.auva.hostLiveRoom(
        hostName.trim() || 'Host AuvaDesk',
        currentSong,
        isPlaying,
        currentTime
      );
      setLiveState(state);
      showToast(isId ? `Ruang ${state.roomCode} aktif di jaringan lokal.` : `LAN room ${state.roomCode} is now live.`);
    } catch (err) {
      setLiveError(err instanceof Error ? err.message : 'Gagal membuat ruang.');
    } finally {
      setLiveBusy(false);
    }
  };

  const handleJoinRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!window.auva || !joinUrlInput.trim()) return;
    setLiveBusy(true);
    setLiveError(null);
    try {
      const res = await window.auva.joinLiveRoom(joinUrlInput.trim(), guestName.trim() || 'Teman AuvaDesk');
      if (res.ok && res.state) {
        setLiveState(res.state);
        showToast(isId ? `Terhubung ke ruang ${res.state.roomCode}.` : `Joined room ${res.state.roomCode}.`);
      } else {
        setLiveError(res.error || (isId ? 'Gagal terhubung ke ruang host.' : 'Failed to join host room.'));
      }
    } finally {
      setLiveBusy(false);
    }
  };

  const handleLeaveRoom = async () => {
    if (!window.auva) return;
    const state = await window.auva.leaveLiveRoom();
    setLiveState(state);
    showToast(isId ? 'Keluar dari ruang Dengar Bersama.' : 'Left Listen Together room.');
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatText.trim() || !window.auva) return;
    const msg = chatText.trim();
    setChatText('');
    await window.auva.sendLiveChat(msg);
  };

  const handleRequestSong = async () => {
    const song = candidatePool.find((s) => s.id === requestSongId);
    if (!song || !window.auva) return;
    const res = await window.auva.requestLiveSong(song);
    if (res.ok) showToast(isId ? `Permintaan lagu "${song.title}" dikirim.` : `Requested "${song.title}".`);
    else if (res.error) showToast(res.error);
  };

  const handleVoteSkip = async () => {
    if (!window.auva) return;
    const res = await window.auva.voteSkipLiveSong();
    showToast(
      res.skipped
        ? isId ? 'Vote tercapai! Lagu dilewati.' : 'Vote passed! Skipping track.'
        : isId ? `Vote lewati: ${res.votes}/${res.needed}` : `Skip votes: ${res.votes}/${res.needed}`
    );
  };

  // ---- Titik Temu calculations ----
  const mySnapshot = useMemo<TasteSnapshot>(() => {
    let peakHour: number | null = null;
    if (stats?.hourlyPlays) {
      let best = 0;
      stats.hourlyPlays.forEach((v, h) => {
        if (v > best) {
          best = v;
          peakHour = h;
        }
      });
    }
    const artistSet = new Set<string>();
    stats?.topArtists.forEach((a) => artistSet.add(a.artist));
    likedSongs.forEach((s) => {
      if (s.artistNames) artistSet.add(s.artistNames.split(/[,&]/)[0].trim());
    });

    const songSource =
      stats && stats.topSongs.length > 0 ? stats.topSongs.map((t) => t.song) : likedSongs.length > 0 ? likedSongs : allSongs;

    return {
      v: 1,
      name: ytAccount.name || settings.profileName?.trim() || 'Pengguna AuvaDesk',
      peakHour,
      totalPlays: stats?.totalPlays ?? 0,
      artists: Array.from(artistSet).filter(Boolean).slice(0, 12),
      songs: songSource.slice(0, 12).map((s) => ({
        id: s.id,
        title: s.title,
        artistNames: s.artistNames,
        thumbnailUrl: s.thumbnailUrl,
        durationSec: s.durationSec,
      })),
    };
  }, [stats, likedSongs, allSongs, ytAccount.name, settings.profileName]);

  const myTasteCode = useMemo(() => encodeTaste(mySnapshot), [mySnapshot]);

  const handleAnalyzeMatch = () => {
    setMatchError(null);
    const friend = decodeTaste(friendCodeInput);
    if (!friend) {
      setMatchError(
        isId
          ? 'Kode selera tidak valid. Pastikan kamu menempel seluruh kode yang diawali AUVA1:'
          : 'Invalid taste code. Paste the full code starting with AUVA1:'
      );
      setMatchReport(null);
      return;
    }

    const myArtistsLow = new Map(mySnapshot.artists.map((a) => [a.toLowerCase(), a]));
    const sharedArtists: string[] = [];
    for (const fa of friend.artists) {
      if (myArtistsLow.has(fa.toLowerCase())) sharedArtists.push(fa);
    }

    const mySongIds = new Set(mySnapshot.songs.map((s) => s.id));
    const mySongTitles = new Set(mySnapshot.songs.map((s) => s.title.toLowerCase()));
    const sharedSongTitles: string[] = [];
    for (const fs of friend.songs) {
      if (mySongIds.has(fs.id) || mySongTitles.has(fs.title.toLowerCase())) {
        sharedSongTitles.push(fs.title);
      }
    }

    const unionArtists = new Set([
      ...mySnapshot.artists.map((a) => a.toLowerCase()),
      ...friend.artists.map((a) => a.toLowerCase()),
    ]);
    const unionSongs = new Set([
      ...mySnapshot.songs.map((s) => s.id),
      ...friend.songs.map((s) => s.id),
    ]);

    const artistRatio = unionArtists.size > 0 ? sharedArtists.length / unionArtists.size : 0;
    const songRatio = unionSongs.size > 0 ? sharedSongTitles.length / unionSongs.size : 0;
    const hourBonus =
      mySnapshot.peakHour !== null && friend.peakHour !== null
        ? Math.max(0, 1 - Math.abs(mySnapshot.peakHour - friend.peakHour) / 12) * 0.15
        : 0;

    const rawPct = Math.round(Math.min(100, (artistRatio * 0.6 + songRatio * 0.25 + hourBonus) * 100));

    const seen = new Set<string>();
    const blendSongs: Song[] = [];
    const maxLen = Math.max(mySnapshot.songs.length, friend.songs.length);
    for (let i = 0; i < maxLen; i++) {
      for (const src of [mySnapshot.songs[i], friend.songs[i]]) {
        if (src && !seen.has(src.id)) {
          seen.add(src.id);
          blendSongs.push({
            id: src.id,
            title: src.title,
            artistNames: src.artistNames,
            artistIds: '',
            albumId: null,
            albumTitle: null,
            durationSec: src.durationSec,
            thumbnailUrl: src.thumbnailUrl,
            explicit: false,
            isVideo: false,
            likedAt: null,
            addedAt: null,
            source: 'ytmusic',
          });
        }
      }
    }

    setMatchReport({
      friendName: friend.name,
      scorePct: rawPct,
      sharedArtists,
      sharedSongTitles,
      friendPeakHour: friend.peakHour,
      myPeakHour: mySnapshot.peakHour,
      blendSongs: blendSongs.slice(0, 20),
    });
  };

  const handleCreateBlendPlaylist = async () => {
    if (!matchReport || matchReport.blendSongs.length === 0 || !window.auva) return;
    setCreatingBlend(true);
    try {
      const title = isId
        ? `Titik Temu: ${mySnapshot.name} & ${matchReport.friendName}`
        : `Taste Blend: ${mySnapshot.name} & ${matchReport.friendName}`;
      await window.auva.createPlaylist(title, matchReport.blendSongs);
      await refreshLibrary();
      showToast(isId ? `Playlist "${title}" dibuat!` : `Playlist "${title}" created!`);
      setActiveTab('library');
    } finally {
      setCreatingBlend(false);
    }
  };

  const currentRound = rounds[roundIdx];
  const pinnedMsg = liveState.messages.find((m) => m.pinned);

  return (
    <div className="stage-inner">
      <header className="page-header">
        <div>
          <h1 className="display-title">
            {tab === 'live' ? (isId ? 'Dengar Bersama' : 'Listen Together') : tab === 'tebak' ? (isId ? 'Tebak Lagu' : 'Guess the Song') : isId ? 'Titik Temu' : 'Taste Blend'}
          </h1>
          <p className="page-subtitle">
            {isId
              ? 'Dengar Bersama LAN 2.0 (request lagu & vote skip), Tebak Lagu 1 detik & 10 detik, serta Titik Temu.'
              : 'LAN Listen Together 2.0 (song requests & vote-skip), 1s & 10s Guess the Song, and Taste Blend.'}
          </p>
        </div>
        <div className="tab-bar" role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'live'} className={`tab-btn${tab === 'live' ? ' active' : ''}`} onClick={() => setTab('live')}>
            {isId ? 'Dengar Bersama' : 'Listen Together'}
            {liveState.role !== 'idle' ? ' (Live)' : ''}
          </button>
          <button type="button" role="tab" aria-selected={tab === 'tebak'} className={`tab-btn${tab === 'tebak' ? ' active' : ''}`} onClick={() => setTab('tebak')}>
            {isId ? 'Tebak Lagu 2.0' : 'Guess the Song 2.0'}
          </button>
          <button type="button" role="tab" aria-selected={tab === 'titik'} className={`tab-btn${tab === 'titik' ? ' active' : ''}`} onClick={() => setTab('titik')}>
            {isId ? 'Titik Temu' : 'Taste Blend'}
          </button>
        </div>
      </header>

      {/* ---- TAB 1: TEBAK LAGU 2.0 ---- */}
      {tab === 'tebak' && (
        <div className="eq-layout">
          <section className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div className="section-header" style={{ marginBottom: 0 }}>
              <h2 className="section-title">
                {clipModeSec === 1
                  ? isId ? 'Kuis Audio Kilat (1 Detik)' : '1-Second Blitz Quiz'
                  : isId ? 'Kuis Audio Klasik (10 Detik)' : '10-Second Classic Quiz'}
              </h2>
              <span className="tanya-meta-chip">
                {candidatePool.length} {isId ? 'lagu siap' : 'songs ready'}
              </span>
            </div>

            {quizPhase === 'idle' && (
              <div className="state-box" style={{ background: 'var(--bg-recessed)' }}>
                <IconNote size={30} />
                <h3 className="state-title">{isId ? 'Uji Telinga Musikmu' : 'Test Your Music Ear'}</h3>

                {/* Mode, Rounds, Source Pickers */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10, width: '100%', maxWidth: 440, alignItems: 'center' }}>
                  <div className="preset-chips" style={{ justifyContent: 'center' }}>
                    <button type="button" className={`preset-chip${clipModeSec === 1 ? ' active' : ''}`} onClick={() => setClipModeSec(1)}>
                      {isId ? 'Mode 1 Detik (+50 bonus)' : '1-Sec Blitz (+50)'}
                    </button>
                    <button type="button" className={`preset-chip${clipModeSec === 10 ? ' active' : ''}`} onClick={() => setClipModeSec(10)}>
                      {isId ? 'Mode 10 Detik' : '10-Sec Classic'}
                    </button>
                    <button type="button" className={`preset-chip${totalRoundsCfg === 5 ? ' active' : ''}`} onClick={() => setTotalRoundsCfg(5)}>
                      5 {isId ? 'Ronde' : 'Rounds'}
                    </button>
                    <button type="button" className={`preset-chip${totalRoundsCfg === 10 ? ' active' : ''}`} onClick={() => setTotalRoundsCfg(10)}>
                      10 {isId ? 'Ronde' : 'Rounds'}
                    </button>
                  </div>

                  <div className="preset-chips" style={{ justifyContent: 'center' }}>
                    {(
                      [
                        ['all', isId ? 'Semua' : 'All'],
                        ['top', isId ? 'Sering diputar' : 'Most played'],
                        ['liked', isId ? 'Disukai' : 'Liked'],
                        ['charts', isId ? 'Tangga lagu' : 'Charts'],
                      ] as Array<[QuizSource, string]>
                    ).map(([src, lbl]) => (
                      <button key={src} type="button" className={`preset-chip${quizSource === src ? ' active' : ''}`} onClick={() => setQuizSource(src)}>
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>

                {quizError && <div className="banner-error">{quizError}</div>}
                <div className="form-row" style={{ justifyContent: 'center', marginTop: 6 }}>
                  <button type="button" className="btn-primary" disabled={candidatePool.length < 4} onClick={startQuiz}>
                    <IconPlay size={15} /> {isId ? `Mulai ${totalRoundsCfg} Ronde` : `Start ${totalRoundsCfg} Rounds`}
                  </button>
                  <button type="button" className="btn-secondary" disabled={fetchingPool} onClick={loadStarterPool}>
                    {fetchingPool ? (isId ? 'Memuat...' : 'Loading...') : isId ? 'Tambah Lagu Populer' : 'Load Popular Songs'}
                  </button>
                </div>
              </div>
            )}

            {(quizPhase === 'loading' || quizPhase === 'playing' || quizPhase === 'answered') && currentRound && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <span className="tanya-meta-chip">
                    {isId ? 'Ronde' : 'Round'} {roundIdx + 1} / {rounds.length} · {clipModeSec}s
                  </span>
                  <div style={{ display: 'flex', gap: 12, fontFamily: 'var(--font-mono)', fontSize: 13 }}>
                    <span>{isId ? 'Skor' : 'Score'}: <strong>{score}</strong></span>
                    <span>Streak: <strong>{streak}</strong></span>
                    <span style={{ color: timeLeft <= 3 ? '#e25563' : 'var(--accent-text)' }}>{timeLeft}s</span>
                  </div>
                </div>

                <div style={{ height: 6, borderRadius: 99, background: 'var(--bg-recessed)', overflow: 'hidden' }}>
                  <div
                    style={{
                      width: `${(timeLeft / 10) * 100}%`,
                      height: '100%',
                      background: timeLeft <= 3 ? '#e25563' : 'var(--accent)',
                      transition: 'width 0.3s linear',
                    }}
                  />
                </div>

                {quizPhase === 'loading' && (
                  <div className="banner-warn">{isId ? 'Menyiapkan cuplikan audio...' : 'Preparing audio clip...'}</div>
                )}
                {quizError && <div className="banner-error">{quizError}</div>}

                {quizPhase === 'answered' && (
                  <div className="panel-card" style={{ background: 'var(--bg-recessed)', display: 'flex', alignItems: 'center', gap: 14, padding: 14 }}>
                    {currentRound.answer.thumbnailUrl && (
                      <img src={currentRound.answer.thumbnailUrl} alt="" style={{ width: 56, height: 56, borderRadius: 10, objectFit: 'cover' }} />
                    )}
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: 12, color: selectedId === currentRound.answer.id ? '#34d399' : '#e25563', fontWeight: 700 }}>
                        {selectedId === currentRound.answer.id
                          ? isId ? 'Jawaban Benar!' : 'Correct!'
                          : selectedId === '__timeout__'
                            ? isId ? 'Waktu Habis' : 'Time Up'
                            : isId ? 'Kurang Tepat' : 'Incorrect'}
                      </div>
                      <div style={{ fontWeight: 700, fontSize: 15 }}>{currentRound.answer.title}</div>
                      <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>{currentRound.answer.artistNames}</div>
                    </div>
                    <button type="button" className="btn-primary" onClick={nextRound}>
                      {roundIdx + 1 < rounds.length ? (isId ? 'Ronde Berikutnya' : 'Next Round') : isId ? 'Lihat Hasil' : 'See Results'}
                    </button>
                  </div>
                )}

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 10 }}>
                  {currentRound.options.map((opt) => {
                    const isAnswer = opt.id === currentRound.answer.id;
                    const isPicked = opt.id === selectedId;
                    let borderColor = 'var(--border)';
                    let bg = 'var(--bg-recessed)';
                    if (quizPhase === 'answered') {
                      if (isAnswer) {
                        borderColor = '#34d399';
                        bg = 'rgba(52, 211, 153, 0.14)';
                      } else if (isPicked) {
                        borderColor = '#e25563';
                        bg = 'rgba(226, 85, 99, 0.14)';
                      }
                    }
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={quizPhase === 'answered'}
                        onClick={() => submitAnswer(opt)}
                        style={{
                          textAlign: 'left',
                          padding: '12px 14px',
                          borderRadius: 'var(--radius-ctrl)',
                          border: `1px solid ${borderColor}`,
                          background: bg,
                          color: 'var(--ink)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 3,
                        }}
                      >
                        <span style={{ fontWeight: 600, fontSize: 13.5 }}>{opt.title}</span>
                        <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>{opt.artistNames}</span>
                      </button>
                    );
                  })}
                </div>

                {quizPhase !== 'answered' && (
                  <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                    <button type="button" className="btn-secondary" onClick={nextRound}>
                      {isId ? 'Lewati Ronde' : 'Skip Round'}
                    </button>
                  </div>
                )}
              </div>
            )}

            {quizPhase === 'done' && (
              <div className="state-box" style={{ background: 'var(--bg-recessed)' }}>
                <div style={{ fontSize: 12, color: 'var(--accent-text)', fontWeight: 700 }}>{isId ? 'PERMAINAN SELESAI' : 'GAME COMPLETE'}</div>
                <div style={{ fontFamily: 'var(--font-display)', fontSize: 42 }}>{score}</div>
                <p className="state-body">
                  {isId ? `Streak terbaik: ${bestStreak} dari ${rounds.length} ronde (${clipModeSec}s mode).` : `Best streak: ${bestStreak}/${rounds.length}.`}
                </p>
                <div className="form-row">
                  <button type="button" className="btn-primary" onClick={startQuiz}>{isId ? 'Main Lagi' : 'Play Again'}</button>
                  <button type="button" className="btn-secondary" onClick={shareChallengeSummary}>{isId ? 'Salin Tantangan Teman' : 'Copy Friend Challenge'}</button>
                </div>
              </div>
            )}
          </section>

          <section className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h2 className="section-title">{isId ? 'Riwayat Skor Tebak Lagu' : 'Guess the Song Leaderboard'}</h2>
            {scoreHistory.length === 0 ? (
              <p className="state-body" style={{ textAlign: 'left' }}>
                {isId ? 'Belum ada skor tersimpan.' : 'No saved scores yet.'}
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {scoreHistory.slice(0, 10).map((entry, idx) => (
                  <div
                    key={entry.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '10px 12px',
                      borderRadius: 'var(--radius-ctrl)',
                      background: 'var(--bg-recessed)',
                      border: '1px solid var(--border)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span className="tanya-meta-chip">#{idx + 1}</span>
                      <div>
                        <div style={{ fontWeight: 700, fontFamily: 'var(--font-mono)' }}>{entry.score} pts</div>
                        <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                          Streak {entry.bestStreak}/{entry.totalRounds} · {entry.avgSec}s avg
                        </div>
                      </div>
                    </div>
                    <span style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>{new Date(entry.playedAt).toLocaleDateString()}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ---- TAB 2: DENGAR BERSAMA 2.0 (exact ref_04_sosial.png layout!) ---- */}
      {tab === 'live' && (
        <div className="social-live-layout">
          {liveState.role === 'idle' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
              <form className="form-row" onSubmit={handleJoinRoom}>
                <button type="button" className="btn-primary" disabled={liveBusy} onClick={handleHostRoom}>
                  {liveBusy ? (isId ? 'Membuka...' : 'Starting...') : isId ? 'Buat ruang' : 'Create room'}
                </button>
                <input
                  type="text"
                  className="text-input"
                  style={{ maxWidth: 320 }}
                  value={joinUrlInput}
                  onChange={(e) => setJoinUrlInput(e.target.value)}
                  placeholder={isId ? 'Kode atau tautan ruang LAN' : 'Room code or LAN link'}
                />
                {joinUrlInput.trim() && (
                  <button type="submit" className="btn-secondary" disabled={liveBusy}>
                    {isId ? 'Gabung' : 'Join'}
                  </button>
                )}
              </form>
              {liveError && <div className="banner-error">{liveError}</div>}

              <div className="room-grid">
                <div className="room-card">
                  <div style={{ fontFamily: 'var(--font-display)', fontSize: 22, fontWeight: 800 }}>
                    {isId ? 'Ruang Host LAN Kamu' : 'Your LAN Host Room'}
                  </div>
                  <div style={{ fontSize: 13, color: 'var(--ink-muted)' }}>
                    {currentSong ? `${currentSong.title}, ${currentSong.artistNames}` : isId ? 'Sinkronkan lagu secara real-time di Wi-Fi lokal.' : 'Sync music live over local Wi-Fi.'}
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 12 }}>
                    <span style={{ fontSize: 12.5, color: '#4ade80' }}>● {hostName}</span>
                    <button type="button" className="btn-primary" style={{ minHeight: 36, padding: '0 18px' }} onClick={handleHostRoom}>
                      {isId ? 'Buka' : 'Host'}
                    </button>
                  </div>
                </div>

                <div className="room-card">
                  <div style={{ fontFamily: 'var(--font-display)', fontSize: 20, fontWeight: 800 }}>
                    {isId ? 'Tebak Lagu 1 Detik' : '1-Sec Song Quiz'}
                  </div>
                  <div style={{ fontSize: 13, color: 'var(--ink-muted)' }}>
                    {isId ? 'Uji telinga dari pustaka & tangga lagu.' : 'Test your ear from charts & library.'}
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
                    <button type="button" className="btn-primary" style={{ minHeight: 36, padding: '0 18px' }} onClick={() => setTab('tebak')}>
                      {isId ? 'Main' : 'Play'}
                    </button>
                  </div>
                </div>

                <div className="room-card">
                  <div style={{ fontFamily: 'var(--font-display)', fontSize: 20, fontWeight: 800 }}>
                    {isId ? 'Titik Temu Selera' : 'Taste Blend'}
                  </div>
                  <div style={{ fontSize: 13, color: 'var(--ink-muted)' }}>
                    {isId ? 'Bandingkan kode AUVA1 & buat playlist gabungan.' : 'Compare taste codes & build a blend.'}
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
                    <button type="button" className="btn-primary" style={{ minHeight: 36, padding: '0 18px' }} onClick={() => setTab('titik')}>
                      {isId ? 'Buka' : 'Open'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <section className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="section-header" style={{ marginBottom: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span className="tanya-meta-chip" style={{ color: '#4ade80', borderColor: '#4ade80' }}>
                    {liveState.role === 'host' ? 'HOST' : 'GUEST'} · {liveState.roomCode}
                  </span>
                  <h2 className="section-title">{isId ? 'Ruang Aktif' : 'Active Room'}</h2>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  {liveState.role === 'host' && (
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ minHeight: 32, fontSize: 12 }}
                      onClick={async () => {
                        const st = await window.auva.regenerateLiveRoomCode();
                        setLiveState(st);
                        showToast(isId ? `Kode ruang baru: ${st.roomCode}` : `New code: ${st.roomCode}`);
                      }}
                    >
                      {isId ? 'Ganti Kode' : 'New Code'}
                    </button>
                  )}
                  <button type="button" className="btn-secondary" style={{ minHeight: 32, fontSize: 12 }} onClick={handleLeaveRoom}>
                    {isId ? 'Keluar' : 'Leave'}
                  </button>
                </div>
              </div>

              <div className="form-row">
                <input type="text" className="text-input" readOnly value={liveState.joinUrl} />
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    navigator.clipboard.writeText(liveState.joinUrl);
                    showToast(isId ? 'Tautan ruang disalin!' : 'Room link copied!');
                  }}
                >
                  {isId ? 'Salin' : 'Copy'}
                </button>
              </div>

              <div className="preset-chips">
                {liveState.members.map((m) => (
                  <span key={m} className="tanya-meta-chip">{m}</span>
                ))}
              </div>

              <div className="panel-card" style={{ background: 'rgba(255,255,255,0.06)', padding: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <div>
                  <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>{isId ? 'Sedang Diputar Bersama' : 'Now Playing Together'}</div>
                  <div style={{ fontWeight: 700, marginTop: 2 }}>
                    {liveState.currentSong ? `${liveState.currentSong.title} · ${liveState.currentSong.artistNames}` : isId ? 'Belum ada lagu' : 'Idle'}
                  </div>
                </div>
                <button type="button" className="btn-secondary" style={{ minHeight: 32 }} onClick={handleVoteSkip}>
                  {isId ? `Lewati lagu ini? (${liveState.skipVotes?.length ?? 0})` : `Vote skip (${liveState.skipVotes?.length ?? 0})`}
                </button>
              </div>

              <div style={{ borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div className="setting-label">{isId ? 'Minta Lagu (Request)' : 'Request a Song'}</div>
                <div className="form-row">
                  <select className="select-input" style={{ flex: 1 }} value={requestSongId} onChange={(e) => setRequestSongId(e.target.value)}>
                    <option value="">{isId ? '-- Pilih lagu untuk diminta --' : '-- Pick a song --'}</option>
                    {candidatePool.slice(0, 50).map((s) => (
                      <option key={s.id} value={s.id}>{s.title} - {s.artistNames}</option>
                    ))}
                  </select>
                  <button type="button" className="btn-primary" style={{ minHeight: 38 }} disabled={!requestSongId} onClick={handleRequestSong}>
                    {isId ? 'Kirim' : 'Request'}
                  </button>
                </div>

                {(liveState.requests?.length ?? 0) > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {liveState.requests!.map((req) => (
                      <div key={req.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', borderRadius: 12, background: 'rgba(255,255,255,0.06)' }}>
                        <div>
                          <div style={{ fontWeight: 700, fontSize: 13 }}>{req.song.title}</div>
                          <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>{req.requester}</div>
                        </div>
                        {liveState.role === 'host' && (
                          <div style={{ display: 'flex', gap: 4 }}>
                            <button type="button" className="btn-primary" style={{ minHeight: 28, padding: '0 10px', fontSize: 12 }} onClick={async () => { await window.auva.approveLiveRequest(req.id); playSong(req.song); }}>
                              {isId ? 'Putar' : 'Play'}
                            </button>
                            <button type="button" className="btn-ghost" style={{ minHeight: 28 }} onClick={() => window.auva.dismissLiveRequest(req.id)}>&times;</button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          )}

          {/* Right Floating Liquid Glass Chat Panel (ref_04_sosial.png!) */}
          <aside className="floating-chat-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontFamily: 'var(--font-display)', fontSize: 20 }}>{isId ? 'Obrolan ruang' : 'Room chat'}</strong>
              <span style={{ fontSize: 12.5, color: '#4ade80', fontWeight: 600 }}>
                ● {liveState.role !== 'idle' ? `${liveState.members.length} online` : 'LAN Siap'}
              </span>
            </div>

            {pinnedMsg && (
              <div className="banner-warn" style={{ padding: '7px 12px', fontSize: 12.5 }}>
                <span><IconPin size={12} filled /> <strong>{pinnedMsg.sender}:</strong> {pinnedMsg.text}</span>
              </div>
            )}

            <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }}>
              {liveState.messages.length === 0 ? (
                <div style={{ fontSize: 13, color: 'var(--ink-muted)', marginTop: 12 }}>
                  {liveState.role === 'idle'
                    ? isId ? 'Buat ruang LAN atau gabung ke teman untuk mulai mengobrol sambil dengar musik bersama.' : 'Host or join a LAN room to chat live.'
                    : isId ? 'Belum ada pesan. Sapa temanmu di bawah.' : 'No messages yet.'}
                </div>
              ) : (
                liveState.messages.map((msg) => (
                  <div key={msg.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <div style={{ padding: '9px 13px', borderRadius: 16, background: 'rgba(255,255,255,0.08)', maxWidth: '88%' }}>
                      <div style={{ fontSize: 11.5, color: '#74c0f5', fontWeight: 700 }}>{msg.sender}</div>
                      <div style={{ fontSize: 13.5, marginTop: 2 }}>{msg.text}</div>
                    </div>
                    {liveState.role === 'host' && (
                      <button type="button" className="icon-btn" onClick={() => window.auva.pinLiveChatMessage(msg.id)}>
                        <IconPin size={12} filled={Boolean(msg.pinned)} />
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>

            <form className="form-row" onSubmit={handleSendChat}>
              <input
                type="text"
                className="text-input"
                disabled={liveState.role === 'idle'}
                value={chatText}
                onChange={(e) => setChatText(e.target.value)}
                placeholder={isId ? 'Tulis pesan' : 'Write a message'}
              />
              <button type="submit" className="circle-glass-btn" style={{ width: 40, height: 40 }} disabled={liveState.role === 'idle' || !chatText.trim()} aria-label="Send">
                &uarr;
              </button>
            </form>
          </aside>
        </div>
      )}

      {/* ---- TAB 3: TITIK TEMU (TASTE BLEND) ---- */}
      {tab === 'titik' && (
        <div className="eq-layout">
          <section className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <h2 className="section-title">{isId ? 'Kode Selera Musikmu' : 'Your Taste Code'}</h2>
            <p className="setting-desc" style={{ fontSize: 13 }}>
              {isId
                ? `Dirangkum dari ${mySnapshot.artists.length} artis teratas dan ${mySnapshot.songs.length} lagu pilihan di riwayat lokalmu. Bagikan kode ini ke teman.`
                : `Built from your top ${mySnapshot.artists.length} artists and ${mySnapshot.songs.length} tracks in local history.`}
            </p>
            <textarea className="text-input" readOnly rows={4} value={myTasteCode} style={{ padding: 10, fontFamily: 'var(--font-mono)', fontSize: 11.5, resize: 'none' }} />
            <div className="form-row">
              <button
                type="button"
                className="btn-primary"
                onClick={() => {
                  navigator.clipboard.writeText(myTasteCode);
                  showToast(isId ? 'Kode Selera disalin ke papan klip!' : 'Taste Code copied!');
                }}
              >
                <IconCheck size={15} /> {isId ? 'Salin Kode Selera' : 'Copy Taste Code'}
              </button>
            </div>
          </section>

          <section className="panel-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <h2 className="section-title">{isId ? 'Bandingkan dengan Teman' : 'Compare With a Friend'}</h2>
            <textarea
              className="text-input"
              rows={4}
              value={friendCodeInput}
              onChange={(e) => setFriendCodeInput(e.target.value)}
              placeholder={isId ? 'Tempel kode AUVA1:... dari temanmu di sini' : 'Paste AUVA1:... code here'}
              style={{ padding: 10, fontFamily: 'var(--font-mono)', fontSize: 11.5, resize: 'vertical' }}
            />
            {matchError && <div className="banner-error">{matchError}</div>}
            <div className="form-row">
              <button type="button" className="btn-primary" disabled={!friendCodeInput.trim()} onClick={handleAnalyzeMatch}>
                {isId ? 'Analisis Titik Temu' : 'Analyze Taste Match'}
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  setFriendCodeInput(myTasteCode);
                  showToast(isId ? 'Kode sendiri dimuat untuk uji cepat.' : 'Loaded own code for quick test.');
                }}
              >
                {isId ? 'Uji dengan Kode Sendiri' : 'Test with Own Code'}
              </button>
            </div>

            {matchReport && (
              <div className="panel-card" style={{ background: 'var(--bg-recessed)', display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontSize: 12, color: 'var(--accent-text)', fontWeight: 700 }}>{isId ? 'KECOCOKAN SELERA' : 'TASTE MATCH'}</div>
                    <div style={{ fontWeight: 700, fontSize: 16 }}>{mySnapshot.name} & {matchReport.friendName}</div>
                  </div>
                  <div style={{ fontFamily: 'var(--font-display)', fontSize: 36, color: 'var(--accent-text)' }}>{matchReport.scorePct}%</div>
                </div>

                {matchReport.sharedArtists.length > 0 && (
                  <div className="preset-chips">
                    {matchReport.sharedArtists.map((a) => (
                      <span key={a} className="tanya-meta-chip">{a}</span>
                    ))}
                  </div>
                )}

                <button type="button" className="btn-primary" disabled={creatingBlend || matchReport.blendSongs.length === 0} onClick={handleCreateBlendPlaylist}>
                  {creatingBlend ? (isId ? 'Menyimpan...' : 'Creating...') : isId ? 'Buat Playlist Titik Temu' : 'Create Taste Blend Playlist'}
                </button>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
