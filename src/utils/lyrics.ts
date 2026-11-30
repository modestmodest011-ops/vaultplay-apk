export interface ParsedLyricLine {
  id: string;
  text: string;
  time: number | null;
  estimatedTime: number;
  isExplicitTimestamp: boolean;
}

export interface ParsedLyricsResult {
  lines: ParsedLyricLine[];
  hasTimestamps: boolean;
}

const TIMESTAMP_REGEX = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
const METADATA_TAG_REGEX = /^\[(ti|ar|al|au|by|offset|re|ve|length):.*\]$/i;

export function formatTimestampTag(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `[${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}]`;
}

export function parseLyrics(raw: string | undefined, totalDuration: number): ParsedLyricsResult {
  if (!raw || !raw.trim()) {
    return {lines: [], hasTimestamps: false};
  }

  const rawLines = raw.split(/\r?\n/);
  const explicitEntries: Array<{text: string; time: number}> = [];
  const plainLines: string[] = [];

  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    if (METADATA_TAG_REGEX.test(trimmed)) continue;

    TIMESTAMP_REGEX.lastIndex = 0;
    const matches = Array.from(trimmed.matchAll(TIMESTAMP_REGEX));

    if (matches.length > 0) {
      const cleanText = trimmed.replace(TIMESTAMP_REGEX, '').trim() || '···';
      for (const m of matches) {
        const mins = Number(m[1]);
        const secs = Number(m[2]);
        const fracRaw = m[3] ?? '0';
        const frac = fracRaw.length === 3 ? Number(fracRaw) / 1000 : Number(fracRaw) / 100;
        const time = mins * 60 + secs + (Number.isFinite(frac) ? frac : 0);
        explicitEntries.push({text: cleanText, time});
      }
    } else {
      plainLines.push(trimmed);
    }
  }

  if (explicitEntries.length > 0) {
    // Combine any plain lines after or treat explicit sorted timestamps as primary synced lines
    explicitEntries.sort((a, b) => a.time - b.time);
    return {
      hasTimestamps: true,
      lines: explicitEntries.map((entry, idx) => ({
        id: `lrc-${idx}-${entry.time}`,
        text: entry.text,
        time: entry.time,
        estimatedTime: entry.time,
        isExplicitTimestamp: true,
      })),
    };
  }

  const dur = Number.isFinite(totalDuration) && totalDuration > 0 ? totalDuration : 0;
  return {
    hasTimestamps: false,
    lines: plainLines.map((text, idx) => {
      const estimatedTime =
        dur > 0 ? (idx / Math.max(1, plainLines.length)) * dur : idx * 4;
      return {
        id: `plain-${idx}`,
        text,
        time: null,
        estimatedTime,
        isExplicitTimestamp: false,
      };
    }),
  };
}

export function getActiveLyricIndex(
  lines: ParsedLyricLine[],
  currentTime: number,
): number {
  if (lines.length === 0) return -1;
  let active = 0;
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].time ?? lines[i].estimatedTime;
    if (currentTime >= t - 0.15) {
      active = i;
    } else {
      break;
    }
  }
  return active;
}

export function buildWaveformBars(seedString: string, count = 48): number[] {
  let hash = 2166136261;
  for (let i = 0; i < seedString.length; i++) {
    hash ^= seedString.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  const bars: number[] = [];
  let state = Math.abs(hash) || 1337;
  for (let i = 0; i < count; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const envelope = Math.sin(((i + 1) / (count + 1)) * Math.PI);
    const raw = 0.25 + ((state % 1000) / 1000) * 0.75;
    const height = Math.max(0.2, Math.min(1, raw * (0.55 + 0.45 * envelope)));
    bars.push(height);
  }
  return bars;
}
