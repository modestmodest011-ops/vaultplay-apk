export function createOfflineAudioContext(): AudioContext {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
  if (!AudioCtx) {
    throw new Error('Web Audio API is not supported in this browser.');
  }
  return new AudioCtx();
}

export async function decodeTrackAudioBuffer(blob: Blob): Promise<AudioBuffer> {
  const ctx = createOfflineAudioContext();
  try {
    const arrayBuffer = await blob.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    return decoded;
  } finally {
    ctx.close().catch(() => {});
  }
}

export function extractWaveformPeaks(buffer: AudioBuffer, barCount = 100): number[] {
  const channelCount = buffer.numberOfChannels;
  const totalSamples = buffer.length;
  if (totalSamples === 0 || channelCount === 0) {
    return Array.from({length: barCount}, () => 0.15);
  }

  const blockSize = Math.max(1, Math.floor(totalSamples / barCount));
  const peaks: number[] = [];
  const ch0 = buffer.getChannelData(0);
  const ch1 = channelCount > 1 ? buffer.getChannelData(1) : null;

  let globalMax = 0.001;
  for (let i = 0; i < barCount; i++) {
    const start = i * blockSize;
    const end = Math.min(totalSamples, start + blockSize);
    const step = Math.max(1, Math.floor((end - start) / 64));
    let peak = 0;
    for (let j = start; j < end; j += step) {
      const s0 = Math.abs(ch0[j] || 0);
      const s1 = ch1 ? Math.abs(ch1[j] || 0) : 0;
      const val = ch1 ? (s0 + s1) * 0.5 : s0;
      if (val > peak) peak = val;
    }
    if (peak > globalMax) globalMax = peak;
    peaks.push(peak);
  }

  return peaks.map((p) => Math.max(0.08, Math.min(1, p / globalMax)));
}

export function trimAudioBuffer(
  ctx: BaseAudioContext,
  buffer: AudioBuffer,
  startSec: number,
  endSec: number,
): AudioBuffer {
  const sr = buffer.sampleRate;
  const safeStart = Math.max(0, Math.min(startSec, buffer.duration));
  const safeEnd = Math.max(safeStart + 0.05, Math.min(endSec, buffer.duration));
  const startSample = Math.floor(safeStart * sr);
  const endSample = Math.min(buffer.length, Math.floor(safeEnd * sr));
  const frameCount = Math.max(1, endSample - startSample);

  const out = ctx.createBuffer(buffer.numberOfChannels, frameCount, sr);
  const fadeSamples = Math.min(Math.floor(sr * 0.01), Math.floor(frameCount / 4));

  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const src = buffer.getChannelData(ch);
    const dst = out.getChannelData(ch);
    dst.set(src.subarray(startSample, startSample + frameCount));
    for (let i = 0; i < fadeSamples; i++) {
      const gain = i / fadeSamples;
      dst[i] *= gain;
      dst[frameCount - 1 - i] *= gain;
    }
  }
  return out;
}

export function cutOutSegmentAndJoin(
  ctx: BaseAudioContext,
  buffer: AudioBuffer,
  cutStartSec: number,
  cutEndSec: number,
): AudioBuffer {
  const sr = buffer.sampleRate;
  const safeCutStart = Math.max(0, Math.min(cutStartSec, buffer.duration));
  const safeCutEnd = Math.max(safeCutStart, Math.min(cutEndSec, buffer.duration));

  const cutStartSample = Math.floor(safeCutStart * sr);
  const cutEndSample = Math.min(buffer.length, Math.floor(safeCutEnd * sr));

  const headLen = cutStartSample;
  const tailLen = Math.max(0, buffer.length - cutEndSample);
  const totalLen = headLen + tailLen;

  if (totalLen < Math.floor(sr * 0.1)) {
    throw new Error('Remaining audio after cutting is too short. Leave at least 0.1 seconds.');
  }

  const out = ctx.createBuffer(buffer.numberOfChannels, totalLen, sr);
  const spliceFade = Math.min(Math.floor(sr * 0.008), Math.floor(headLen / 2), Math.floor(tailLen / 2));

  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const src = buffer.getChannelData(ch);
    const dst = out.getChannelData(ch);

    if (headLen > 0) {
      dst.set(src.subarray(0, headLen), 0);
      for (let i = 0; i < spliceFade; i++) {
        dst[headLen - 1 - i] *= i / spliceFade;
      }
    }

    if (tailLen > 0) {
      dst.set(src.subarray(cutEndSample, buffer.length), headLen);
      for (let i = 0; i < spliceFade; i++) {
        dst[headLen + i] *= i / spliceFade;
      }
    }
  }

  return out;
}

function writeString(view: DataView, offset: number, str: string): void {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

export function encodeAudioBufferToWav(buffer: AudioBuffer): Blob {
  const numChannels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const numFrames = buffer.length;
  const bytesPerSample = 2; // 16-bit PCM
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = numFrames * blockAlign;
  const arrayBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuffer);

  writeString(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(view, 8, 'WAVE');
  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // AudioFormat = PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); // BitsPerSample
  writeString(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  const channels: Float32Array[] = [];
  for (let c = 0; c < numChannels; c++) {
    channels.push(buffer.getChannelData(c));
  }

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    for (let c = 0; c < numChannels; c++) {
      const sample = Math.max(-1, Math.min(1, channels[c][i] || 0));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], {type: 'audio/wav'});
}

export function sanitizeDownloadName(name: string, suffix = '', ext = 'wav'): string {
  const base = name.replace(/\.[^/.]+$/, '').replace(/[^a-zA-Z0-9-_ ]+/g, '').trim() || 'vaultplay-audio';
  return `${base}${suffix ? `-${suffix}` : ''}.${ext}`;
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const androidBridge =
    typeof window !== 'undefined'
      ? (
          window as unknown as {
            VaultPlayAndroid?: {
              saveBase64File?: (base64Data: string, mimeType: string, filename: string) => boolean;
            };
          }
        ).VaultPlayAndroid
      : undefined;

  if (androidBridge && typeof androidBridge.saveBase64File === 'function') {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      const base64 = commaIdx >= 0 ? result.slice(commaIdx + 1) : result;
      if (base64) {
        androidBridge.saveBase64File?.(base64, blob.type || 'application/octet-stream', filename);
      }
    };
    reader.readAsDataURL(blob);
    return;
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}
