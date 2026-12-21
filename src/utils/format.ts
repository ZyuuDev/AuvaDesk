export function formatTime(sec: number | null | undefined): string {
  if (sec == null || !Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function formatDurationSummary(ms: number, lang: 'id' | 'en'): string {
  const totalMin = Math.round(ms / 60000);
  if (totalMin < 60) {
    return `${totalMin} ${lang === 'id' ? 'menit' : 'min'}`;
  }
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return lang === 'id' ? `${h} jam ${m} mnt` : `${h} hr ${m} min`;
}

export function formatBitrate(bps: number | null | undefined): string {
  if (!bps || bps <= 0) return '';
  return `${Math.round(bps / 1000)} kbps`;
}
