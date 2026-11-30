export interface ExtractedAudioInfo {
  title: string;
  artist: string;
  album: string;
  duration: number;
  format: string;
  mimeType: string;
  coverDataUrl: string | null;
}

export const SUPPORTED_AUDIO_EXTENSIONS = [
  '.mp3',
  '.wav',
  '.m4a',
  '.mp4a',
  '.mp4',
  '.ogg',
  '.opus',
  '.webm',
  '.aac',
  '.flac',
  '.wma',
  '.alac',
  '.aiff',
  '.aif',
  '.m4b',
  '.caf',
  '.3gp',
  '.amr',
  '.lec',
];

export const AUDIO_FILE_ACCEPT =
  'audio/*,video/mp4,video/webm,.mp3,.wav,.m4a,.mp4a,.mp4,.ogg,.opus,.webm,.aac,.flac,.wma,.alac,.aiff,.aif,.m4b,.caf,.3gp,.amr,.lec';

const EXTENSION_MIME_MAP: Record<string, string> = {
  MP3: 'audio/mpeg',
  WAV: 'audio/wav',
  M4A: 'audio/mp4',
  MP4A: 'audio/mp4',
  MP4: 'audio/mp4',
  M4B: 'audio/mp4',
  OGG: 'audio/ogg',
  OPUS: 'audio/opus',
  WEBM: 'audio/webm',
  AAC: 'audio/aac',
  FLAC: 'audio/flac',
  WMA: 'audio/x-ms-wma',
  ALAC: 'audio/mp4',
  AIFF: 'audio/aiff',
  AIF: 'audio/aiff',
  CAF: 'audio/x-caf',
  '3GP': 'audio/3gpp',
  AMR: 'audio/amr',
};

export function inferMimeFromFormat(format: string, fileName?: string): string | null {
  const upper = format.toUpperCase();
  if (EXTENSION_MIME_MAP[upper]) return EXTENSION_MIME_MAP[upper];
  const ext = fileName?.split('.').pop()?.toUpperCase();
  if (ext && EXTENSION_MIME_MAP[ext]) return EXTENSION_MIME_MAP[ext];
  return null;
}

export function isSupportedAudioFile(file: File): boolean {
  const mime = (file.type || '').toLowerCase();
  if (
    mime.startsWith('audio/') ||
    mime === 'video/mp4' ||
    mime === 'video/webm' ||
    mime === 'video/3gpp' ||
    mime === 'application/ogg'
  ) {
    return true;
  }
  const lower = file.name.toLowerCase();
  return SUPPORTED_AUDIO_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

function readSynchsafeInt(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] & 0x7f) << 21) |
    ((bytes[offset + 1] & 0x7f) << 14) |
    ((bytes[offset + 2] & 0x7f) << 7) |
    (bytes[offset + 3] & 0x7f)
  );
}

function readUInt32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) |
      (bytes[offset + 1] << 16) |
      (bytes[offset + 2] << 8) |
      bytes[offset + 3]) >>>
    0
  );
}

function decodeTextFrame(data: Uint8Array): string {
  if (data.length <= 1) return '';
  const encoding = data[0];
  const payload = data.subarray(1);
  try {
    if (encoding === 0) {
      return new TextDecoder('iso-8859-1').decode(payload).replace(/\0+$/g, '').trim();
    }
    if (encoding === 1 || encoding === 2) {
      const hasBomLE = payload.length >= 2 && payload[0] === 0xff && payload[1] === 0xfe;
      const hasBomBE = payload.length >= 2 && payload[0] === 0xfe && payload[1] === 0xff;
      const decoder = new TextDecoder(
        encoding === 2 || hasBomBE ? 'utf-16be' : hasBomLE ? 'utf-16le' : 'utf-16le',
      );
      return decoder
        .decode(hasBomLE || hasBomBE ? payload.subarray(2) : payload)
        .replace(/\0+$/g, '')
        .trim();
    }
    return new TextDecoder('utf-8').decode(payload).replace(/\0+$/g, '').trim();
  } catch {
    return '';
  }
}

function parseApicFrame(data: Uint8Array): string | null {
  if (data.length < 4) return null;
  const encoding = data[0];
  let cursor = 1;

  let mime = '';
  while (cursor < data.length && data[cursor] !== 0) {
    mime += String.fromCharCode(data[cursor]);
    cursor++;
  }
  cursor++;

  if (cursor >= data.length) return null;
  cursor++;

  if (encoding === 1 || encoding === 2) {
    while (cursor + 1 < data.length && !(data[cursor] === 0 && data[cursor + 1] === 0)) {
      cursor += 2;
    }
    cursor += 2;
  } else {
    while (cursor < data.length && data[cursor] !== 0) {
      cursor++;
    }
    cursor++;
  }

  if (cursor >= data.length) return null;
  const imgBytes = data.subarray(cursor);
  if (imgBytes.length < 16) return null;

  const safeMime = mime.startsWith('image/') ? mime : 'image/jpeg';
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < imgBytes.length; i += chunkSize) {
    binary += String.fromCharCode(...imgBytes.subarray(i, i + chunkSize));
  }
  return `data:${safeMime};base64,${btoa(binary)}`;
}

async function parseId3v2(file: File): Promise<{
  title?: string;
  artist?: string;
  album?: string;
  coverDataUrl?: string | null;
}> {
  try {
    const headerSlice = await file.slice(0, 10).arrayBuffer();
    const header = new Uint8Array(headerSlice);
    if (header.length < 10 || header[0] !== 0x49 || header[1] !== 0x44 || header[2] !== 0x33) {
      return {};
    }

    const majorVersion = header[3];
    if (majorVersion < 3 || majorVersion > 4) return {};

    const tagSize = readSynchsafeInt(header, 6);
    const maxRead = Math.min(tagSize + 10, 2 * 1024 * 1024);
    const fullBuffer = await file.slice(0, maxRead).arrayBuffer();
    const bytes = new Uint8Array(fullBuffer);

    let offset = 10;
    if ((header[5] & 0x40) !== 0 && offset + 4 <= bytes.length) {
      const extSize =
        majorVersion === 4 ? readSynchsafeInt(bytes, offset) : readUInt32BE(bytes, offset);
      offset += extSize;
    }

    let title = '';
    let artist = '';
    let album = '';
    let coverDataUrl: string | null = null;

    while (offset + 10 <= bytes.length) {
      if (bytes[offset] === 0) break;

      const frameId = String.fromCharCode(
        bytes[offset],
        bytes[offset + 1],
        bytes[offset + 2],
        bytes[offset + 3],
      );
      const frameSize =
        majorVersion === 4 ? readSynchsafeInt(bytes, offset + 4) : readUInt32BE(bytes, offset + 4);

      if (frameSize <= 0 || offset + 10 + frameSize > bytes.length) {
        break;
      }

      const payload = bytes.subarray(offset + 10, offset + 10 + frameSize);
      if (frameId === 'TIT2' && !title) title = decodeTextFrame(payload);
      else if (frameId === 'TPE1' && !artist) artist = decodeTextFrame(payload);
      else if (frameId === 'TALB' && !album) album = decodeTextFrame(payload);
      else if (frameId === 'APIC' && !coverDataUrl) coverDataUrl = parseApicFrame(payload);

      offset += 10 + frameSize;
    }

    return {
      title: title || undefined,
      artist: artist || undefined,
      album: album || undefined,
      coverDataUrl,
    };
  } catch {
    return {};
  }
}

function getAudioDuration(file: File): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    let settled = false;

    const finish = (dur: number) => {
      if (settled) return;
      settled = true;
      audio.src = '';
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(dur) && dur > 0 ? dur : 0);
    };

    const timer = window.setTimeout(() => finish(0), 3500);
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => {
      window.clearTimeout(timer);
      finish(audio.duration);
    };
    audio.onerror = () => {
      window.clearTimeout(timer);
      finish(0);
    };
    audio.src = url;
  });
}

function parseFilenameFallback(fileName: string): {title: string; artist: string} {
  const base = fileName.replace(/\.[^/.]+$/, '').replace(/_/g, ' ').trim();
  const separatorMatch = base.match(/^(.+?)\s+-\s+(.+)$/);
  if (separatorMatch) {
    return {
      artist: separatorMatch[1].trim(),
      title: separatorMatch[2].trim(),
    };
  }
  return {
    title: base || 'Untitled Audio',
    artist: 'Local Recording',
  };
}

const KNOWN_DISPLAY_FORMATS = new Set([
  'MP3',
  'WAV',
  'M4A',
  'MP4A',
  'MP4',
  'OGG',
  'OPUS',
  'WEBM',
  'AAC',
  'FLAC',
  '3GP',
  'AMR',
  'LEC',
]);

export function detectAudioFormat(file: File): string {
  const ext = file.name.split('.').pop()?.toUpperCase();
  if (ext && KNOWN_DISPLAY_FORMATS.has(ext)) {
    return ext;
  }
  const mime = (file.type || '').toLowerCase();
  if (mime.includes('wav')) return 'WAV';
  if (mime.includes('mpeg') || mime.includes('mp3')) return 'MP3';
  if (mime.includes('mp4a')) return 'MP4A';
  if (mime.includes('m4a') || mime === 'audio/mp4' || mime === 'audio/x-m4a') return 'M4A';
  if (mime === 'video/mp4') return 'MP4';
  if (mime.includes('opus')) return 'OPUS';
  if (mime.includes('ogg')) return 'OGG';
  if (mime.includes('webm')) return 'WEBM';
  if (mime.includes('aac')) return 'AAC';
  if (mime.includes('flac')) return 'FLAC';
  if (mime.includes('3gpp') || mime.includes('3gp')) return '3GP';
  if (mime.includes('amr')) return 'AMR';
  if (ext && ext.length <= 6) return ext;
  return 'AUDIO';
}

export async function extractAudioMetadata(file: File): Promise<ExtractedAudioInfo> {
  const format = detectAudioFormat(file);
  const [id3, duration] = await Promise.all([
    format === 'MP3'
      ? parseId3v2(file)
      : Promise.resolve<{
          title?: string;
          artist?: string;
          album?: string;
          coverDataUrl?: string | null;
        }>({}),
    getAudioDuration(file),
  ]);
  const fallback = parseFilenameFallback(file.name);

  return {
    title: id3.title || fallback.title,
    artist: id3.artist || (format === 'LEC' || format === 'AMR' || format === '3GP' ? 'Voice / Field Recording' : fallback.artist),
    album: id3.album || (format === 'LEC' ? 'Lecture Recording' : 'Device Library'),
    duration,
    format,
    mimeType: file.type || inferMimeFromFormat(format, file.name) || 'Unknown MIME',
    coverDataUrl: id3.coverDataUrl ?? null,
  };
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0:00';
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatListeningTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 1) return '0s';
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}h ${mins}m`;
  }
  if (mins > 0) {
    return `${mins}m ${secs}s`;
  }
  return `${secs}s`;
}

export function formatRelativeTime(timestamp: number | null): string {
  if (!timestamp) return 'Never played';
  const diffMs = Date.now() - timestamp;
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  return `${months}mo ago`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb < 0.1) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  return `${mb.toFixed(1)} MB`;
}
