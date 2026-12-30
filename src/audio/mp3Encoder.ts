import { Mp3Encoder } from '@breezystack/lamejs';

const STANDARD_MP3_SAMPLE_RATES = new Set([32000, 44100, 48000]);

async function ensureMp3CompatibleSampleRate(buffer: AudioBuffer): Promise<AudioBuffer> {
  if (STANDARD_MP3_SAMPLE_RATES.has(buffer.sampleRate)) {
    return buffer;
  }
  const targetRate = buffer.sampleRate % 44100 === 0 ? 44100 : 48000;
  const numChannels = Math.min(2, Math.max(1, buffer.numberOfChannels));
  const targetLength = Math.max(1, Math.ceil(buffer.duration * targetRate));
  const resampleCtx = new OfflineAudioContext(numChannels, targetLength, targetRate);
  const src = resampleCtx.createBufferSource();
  src.buffer = buffer;
  src.connect(resampleCtx.destination);
  src.start(0);
  return resampleCtx.startRendering();
}

/**
 * Encodes a rendered Web Audio AudioBuffer into a studio-quality MP3 Blob (320 kbps stereo by default).
 * Automatically resamples >48 kHz studio buffers to 44.1/48 kHz and applies gentle true-peak safety scaling (-0.3 dBFS).
 */
export async function encodeAudioBufferToMp3(
  rawBuffer: AudioBuffer,
  kbps = 320,
  onProgress?: (percent: number) => void
): Promise<Blob> {
  const buffer = await ensureMp3CompatibleSampleRate(rawBuffer);
  const numChannels = Math.min(2, Math.max(1, buffer.numberOfChannels));
  const sampleRate = buffer.sampleRate;
  const totalSamples = buffer.length;

  const leftFloat = buffer.getChannelData(0);
  const rightFloat = numChannels > 1 ? buffer.getChannelData(1) : leftFloat;

  // Scan true peak across both channels and gently trim only if exceeding -0.3 dBFS (0.966)
  let maxPeak = 0;
  for (let i = 0; i < totalSamples; i++) {
    const aL = Math.abs(leftFloat[i]);
    if (aL > maxPeak) maxPeak = aL;
    if (numChannels > 1) {
      const aR = Math.abs(rightFloat[i]);
      if (aR > maxPeak) maxPeak = aR;
    }
  }
  const ceiling = 0.966; // -0.3 dBFS
  const scale = maxPeak > ceiling ? ceiling / maxPeak : 1.0;

  const encoder = new Mp3Encoder(numChannels, sampleRate, kbps);
  const mp3Chunks: BlobPart[] = [];

  const frameSize = 1152;
  const framesPerBatch = 48; // ~1.15s of audio per yield keeps UI responsive
  const leftPcm = new Int16Array(frameSize);
  const rightPcm = numChannels > 1 ? new Int16Array(frameSize) : null;

  let batches = 0;
  for (let offset = 0; offset < totalSamples; offset += frameSize) {
    const len = Math.min(frameSize, totalSamples - offset);

    for (let i = 0; i < len; i++) {
      const sL = Math.max(-1, Math.min(1, leftFloat[offset + i] * scale));
      leftPcm[i] = sL < 0 ? Math.round(sL * 32768) : Math.round(sL * 32767);
      if (rightPcm) {
        const sR = Math.max(-1, Math.min(1, rightFloat[offset + i] * scale));
        rightPcm[i] = sR < 0 ? Math.round(sR * 32768) : Math.round(sR * 32767);
      }
    }

    const leftSlice = len === frameSize ? leftPcm : leftPcm.subarray(0, len);
    const rightSlice =
      rightPcm ? (len === frameSize ? rightPcm : rightPcm.subarray(0, len)) : undefined;

    const encoded = rightSlice
      ? encoder.encodeBuffer(leftSlice, rightSlice)
      : encoder.encodeBuffer(leftSlice);

    if (encoded.length > 0) {
      mp3Chunks.push(new Uint8Array(encoded));
    }

    batches++;
    if (batches % framesPerBatch === 0) {
      onProgress?.(Math.min(99, Math.round(((offset + len) / totalSamples) * 100)));
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }

  const flushed = encoder.flush();
  if (flushed.length > 0) {
    mp3Chunks.push(new Uint8Array(flushed));
  }

  onProgress?.(100);
  return new Blob(mp3Chunks, { type: 'audio/mpeg' });
}
