// G.711 mu-law <-> PCM16 conversion and linear resampling.
// Twilio Media Streams use 8 kHz mu-law mono; Qwen-Audio-Realtime uses PCM16.

const BIAS = 0x84;
const CLIP = 32635;

/** Decode a mu-law byte to a signed 16-bit linear sample. */
function decodeMuLaw(u) {
  u = ~u & 0xff;
  const sign = u & 0x80;
  const exponent = (u >> 4) & 0x07;
  const mantissa = u & 0x0f;
  let sample = ((mantissa << 3) + BIAS) << exponent;
  sample -= BIAS;
  return sign ? -sample : sample;
}

/** Encode a signed 16-bit linear sample to a mu-law byte. */
function encodeMuLaw(sample) {
  let sign = 0;
  if (sample < 0) {
    sample = -sample;
    sign = 0x80;
  }
  if (sample > CLIP) sample = CLIP;
  sample += BIAS;

  let exponent = 7;
  for (let expMask = 0x4000; (sample & expMask) === 0 && exponent > 0; exponent -= 1) {
    expMask >>= 1;
  }
  const mantissa = (sample >> (exponent + 3)) & 0x0f;
  return ~(sign | (exponent << 4) | mantissa) & 0xff;
}

/** mu-law Buffer -> Int16Array PCM. */
export function mulawToPcm16(mulaw) {
  const out = new Int16Array(mulaw.length);
  for (let i = 0; i < mulaw.length; i += 1) {
    out[i] = decodeMuLaw(mulaw[i]);
  }
  return out;
}

/** Int16Array PCM -> mu-law Buffer. */
export function pcm16ToMulaw(pcm) {
  const out = Buffer.alloc(pcm.length);
  for (let i = 0; i < pcm.length; i += 1) {
    out[i] = encodeMuLaw(pcm[i]);
  }
  return out;
}

/** Linear-interpolation resampler for mono PCM16. */
export function resamplePcm16(input, fromRate, toRate) {
  if (fromRate === toRate || input.length === 0) return input;
  const ratio = fromRate / toRate;
  const outLength = Math.max(1, Math.round(input.length / ratio));
  const out = new Int16Array(outLength);
  for (let i = 0; i < outLength; i += 1) {
    const position = i * ratio;
    const index = Math.floor(position);
    const frac = position - index;
    const a = input[Math.min(index, input.length - 1)];
    const b = input[Math.min(index + 1, input.length - 1)];
    out[i] = Math.round(a + (b - a) * frac);
  }
  return out;
}

export function base64ToBuffer(value) {
  return Buffer.from(String(value || ""), "base64");
}

export function bufferToBase64(buffer) {
  return Buffer.from(buffer).toString("base64");
}

/**
 * Twilio media payload (base64 mu-law 8k) -> base64 PCM16 at `targetRate`.
 */
export function twilioAudioToPcmBase64(payload, targetRate = 16000) {
  const pcm8k = mulawToPcm16(base64ToBuffer(payload));
  const pcm = resamplePcm16(pcm8k, 8000, targetRate);
  return bufferToBase64(Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength));
}

/**
 * Qwen audio delta (base64 PCM16 at `sourceRate`) -> base64 mu-law 8k for Twilio.
 */
export function qwenAudioToTwilioBase64(delta, sourceRate = 24000) {
  const buffer = base64ToBuffer(delta);
  const pcm = new Int16Array(buffer.buffer, buffer.byteOffset, Math.floor(buffer.byteLength / 2));
  const pcm8k = resamplePcm16(pcm, sourceRate, 8000);
  return bufferToBase64(pcm16ToMulaw(pcm8k));
}
