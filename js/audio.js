// 音を読む部品：動画・音声のファイルから音だけを取り出して、1本（モノラル）の数の並びにする。
// 中身：decodeFile（ファイル → 音の並び）・captureFromElement（読めないときに、再生しながら取りこむ）・
//       decodeClip（選んだ所の音を、元の細かさで取り出す）・encodeWav（音 → WAV のファイル）・
//       envelope（短い区切りごとの大きさ）・findVoice（声のありそうな所を探す）・peaks（イラストに使う山の高さ）
// 読む所：app.js
// 音はこの端末の中だけで読み、どこにも送らない。

const RATE = 8000; // 波形には細かい音はいらないので、軽くするため 8000Hz で読む

/** ファイルを読んで { samples, rate, duration } を返す。読めない形式なら投げる */
export async function decodeFile(file) {
  const data = await file.arrayBuffer();
  const buffer = await decodeData(data);
  return { samples: mixDown(buffer), rate: buffer.sampleRate, duration: buffer.duration };
}

/**
 * 選んだ所（start〜end 秒）の音を、元の細かさ（44100Hz・左右の耳はそのまま）で取り出す。
 * 返すのは { channels: [Float32Array, ...], rate }。両はしは 0.01 秒でそっと出入りさせる（ぷつっと鳴らないように）
 */
export async function decodeClip(file, start, end) {
  const data = await file.arrayBuffer();
  const buffer = await decodeData(data, [44100]);
  const channels = [];
  for (let c = 0; c < Math.min(2, buffer.numberOfChannels); c++) channels.push(buffer.getChannelData(c));
  return cutClip(channels, buffer.sampleRate, start, end);
}

/** 音の並び（耳ごと）から start〜end 秒を写し取り、両はしを fade 秒でそっと出入りさせる */
export function cutClip(channels, rate, start, end, fade = 0.01) {
  const len = channels[0].length;
  const a = Math.max(0, Math.min(len, Math.round(start * rate)));
  const b = Math.max(a, Math.min(len, Math.round(end * rate)));
  const f = Math.min(Math.round(fade * rate), Math.floor((b - a) / 2));
  const out = channels.map((ch) => {
    const part = ch.slice(a, b);
    for (let i = 0; i < f; i++) {
      const k = i / f;
      part[i] *= k;
      part[part.length - 1 - i] *= k;
    }
    return part;
  });
  return { channels: out, rate };
}

/** 音を 16bit の WAV（どの端末でも聞ける形）にする。返すのは Uint8Array */
export function encodeWav(channels, rate) {
  const n = channels.length;
  const frames = channels[0].length;
  const bytes = new Uint8Array(44 + frames * n * 2);
  const v = new DataView(bytes.buffer);
  const text = (at, s) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF");
  v.setUint32(4, 36 + frames * n * 2, true);
  text(8, "WAVE");
  text(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // ふつうの PCM
  v.setUint16(22, n, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * n * 2, true);
  v.setUint16(32, n * 2, true);
  v.setUint16(34, 16, true);
  text(36, "data");
  v.setUint32(40, frames * n * 2, true);
  let at = 44;
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < n; c++) {
      const x = Math.max(-1, Math.min(1, channels[c][i]));
      v.setInt16(at, x < 0 ? x * 0x8000 : x * 0x7fff, true);
      at += 2;
    }
  }
  return bytes;
}

/** 音のデータを AudioBuffer にする。rates の速さで順に試し、だめならふつうの速さで読み直す */
async function decodeData(data, rates = [RATE, 22050]) {
  const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const tries = [];
  if (Offline) rates.forEach((r) => tries.push(() => new Offline(1, 1, r)));
  tries.push(() => new (window.AudioContext || window.webkitAudioContext)());
  let lastError;
  for (const make of tries) {
    let ctx;
    try {
      ctx = make();
    } catch (error) {
      lastError = error;
      continue;
    }
    try {
      // decodeAudioData は中身を使いきるので、試すたびに写しを渡す
      return await decodeWith(ctx, data.slice(0));
    } catch (error) {
      lastError = error;
    } finally {
      // ふつうの AudioContext だけ閉じる（OfflineAudioContext には close がない）
      if (typeof ctx.close === "function" && ctx.state !== "closed") ctx.close().catch(() => {});
    }
  }
  throw lastError || new Error("decode");
}

/** 古い Safari の「呼び返し」の形にも合わせて decodeAudioData を待つ */
function decodeWith(ctx, data) {
  return new Promise((resolve, reject) => {
    const result = ctx.decodeAudioData(data, resolve, reject);
    if (result && result.then) result.then(resolve, reject);
  });
}

/** いくつかの耳（チャンネル）を1本にまとめる */
function mixDown(buffer) {
  const n = buffer.numberOfChannels;
  if (n === 1) return buffer.getChannelData(0).slice(0);
  const out = new Float32Array(buffer.length);
  for (let c = 0; c < n; c++) {
    const ch = buffer.getChannelData(c);
    for (let i = 0; i < ch.length; i++) out[i] += ch[i] / n;
  }
  return out;
}

/**
 * ファイルの形式が読めないとき：動画・音声を再生しながら音を取りこむ（いまの位置から maxSec 秒まで）。
 * 返すのは { samples, rate, duration, offset }（offset はファイルの何秒目からか）と止める関数。
 */
export function captureFromElement(media, { maxSec = 30, onTick } = {}) {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  const ctx = new Ctx();
  const source = ctx.createMediaElementSource(media);
  const node = ctx.createScriptProcessor(4096, 1, 1);
  const mute = ctx.createGain();
  mute.gain.value = 0;
  const parts = [];
  let length = 0;
  const offset = media.currentTime;
  node.onaudioprocess = (event) => {
    const input = event.inputBuffer.getChannelData(0);
    parts.push(input.slice(0));
    length += input.length;
    onTick?.(length / ctx.sampleRate);
    if (length / ctx.sampleRate >= maxSec) stop();
  };
  source.connect(node);
  node.connect(mute);
  mute.connect(ctx.destination);
  source.connect(ctx.destination); // 取りこみ中も聞こえるように
  let done;
  const finished = new Promise((resolve) => (done = resolve));
  let stopped = false;
  function stop() {
    if (stopped) return;
    stopped = true;
    media.pause();
    node.disconnect();
    const samples = new Float32Array(length);
    let at = 0;
    for (const p of parts) {
      samples.set(p, at);
      at += p.length;
    }
    const rate = ctx.sampleRate;
    ctx.close().catch(() => {});
    done({ samples, rate, duration: length / rate, offset });
  }
  media.addEventListener("ended", stop, { once: true });
  ctx.resume().then(() => media.play());
  return { finished, stop };
}

/** 短い区切り（step 秒）ごとの音の大きさ（二乗平均の平方根）。返すのは Float32Array */
export function envelope(samples, rate, step = 0.02) {
  const size = Math.max(1, Math.round(rate * step));
  const n = Math.ceil(samples.length / size);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let sum = 0;
    const end = Math.min(samples.length, (i + 1) * size);
    for (let j = i * size; j < end; j++) sum += samples[j] * samples[j];
    out[i] = Math.sqrt(sum / Math.max(1, end - i * size));
  }
  return out;
}

/**
 * 声のありそうな所を探す：いちばん大きい所から左右へ、音が続く間だけ広げる（0.35 秒より短い静けさはつなぐ）。
 * 返すのは { start, end }（秒）。長くても maxSec 秒まで。
 */
export function findVoice(env, step = 0.02, { maxSec = 6, pad = 0.12 } = {}) {
  if (!env.length) return { start: 0, end: 0 };
  let peak = 0;
  for (let i = 1; i < env.length; i++) if (env[i] > env[peak]) peak = i;
  const sorted = Array.from(env).sort((a, b) => a - b);
  const floor = sorted[Math.floor(sorted.length * 0.2)] || 0; // 静かな所の大きさ
  const limit = Math.max(env[peak] * 0.12, floor * 2.5);
  const gap = Math.round(0.35 / step);
  const maxLen = Math.round(maxSec / step);
  let a = peak;
  let b = peak;
  for (let i = peak, quiet = 0; i >= 0 && b - i < maxLen; i--) {
    if (env[i] >= limit) (a = i), (quiet = 0);
    else if (++quiet > gap) break;
  }
  for (let i = peak, quiet = 0; i < env.length && i - a < maxLen; i++) {
    if (env[i] >= limit) (b = i), (quiet = 0);
    else if (++quiet > gap) break;
  }
  const total = env.length * step;
  return { start: Math.max(0, a * step - pad), end: Math.min(total, (b + 1) * step + pad) };
}

/**
 * イラストの山の高さ：start〜end 秒を count 本に分け、それぞれの大きさを 0〜1 にする（いちばん大きい所が 1）。
 * smooth は となりと混ぜる強さ（0〜1）。小さい音も見えるよう、少し持ち上げる（curve）。
 */
export function peaks(samples, rate, start, end, count, { smooth = 0, curve = 0.7 } = {}) {
  const a = Math.max(0, Math.floor(start * rate));
  const b = Math.min(samples.length, Math.ceil(end * rate));
  const out = new Float32Array(count);
  const span = Math.max(1, b - a);
  for (let i = 0; i < count; i++) {
    const s = a + Math.floor((span * i) / count);
    const e = Math.max(s + 1, a + Math.floor((span * (i + 1)) / count));
    let sum = 0;
    let max = 0;
    for (let j = s; j < e && j < samples.length; j++) {
      const v = Math.abs(samples[j]);
      sum += v * v;
      if (v > max) max = v;
    }
    // 大きさは、二乗平均と山のてっぺんの間（声らしいでこぼこを残す）
    out[i] = Math.sqrt(sum / (e - s)) * 0.6 + max * 0.4;
  }
  let values = out;
  if (smooth > 0) {
    const r = Math.max(1, Math.round(smooth * 3));
    values = out.map((_, i) => {
      let total = 0;
      let weight = 0;
      for (let k = -r; k <= r; k++) {
        const v = out[i + k];
        if (v === undefined) continue;
        const w = 1 - Math.abs(k) / (r + 1);
        total += v * w;
        weight += w;
      }
      return total / weight;
    });
  }
  let top = 0;
  for (const v of values) if (v > top) top = v;
  // ふつうの配列で返す（形を作る所で、点の組の配列に map するため）
  return Array.from(values, (v) => (top > 0 ? Math.pow(v / top, curve) : 0));
}
