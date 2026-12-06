// ひびく（HibiQ）の画面の入口：音をえらぶ（ファイル・録音）→ 使う所を切りぬく → 形・言葉・色・使い道を決める → 保存。
// 部品：js/audio.js（音を読む）・js/trim.js（切りぬく）・js/shapes.js（波形の形）・js/scene.js（並べて描く）・
//       js/export.js（保存）・js/store.js（設定を残す）・js/names.js（名前）
// 読む所：index.html

import { decodeFile, decodeClip, cutClip, captureFromElement, envelope, findVoice, peaks } from "./js/audio.js?v=202612062037";
import { createTrim } from "./js/trim.js?v=202612062037";
import { STYLES, isRound } from "./js/shapes.js?v=202612062037";
import { PRESETS, FONTS, COLORS, BACKS, layout, drawScene, loadFonts } from "./js/scene.js?v=202612062037";
import { savePng, saveSvg, saveWav } from "./js/export.js?v=202612062037";
import { loadLook, saveLook } from "./js/store.js?v=202612062037";
import { NAMES } from "./js/names.js?v=202612062037";

const STEP = 0.02; // 切りぬく所の音の大きさの区切り（秒）
const $ = (id) => document.getElementById(id);

const state = {
  look: loadLook(),
  audio: null, // { samples, rate, duration, offset, captured }（offset：ファイルの何秒目からの音か。captured：再生しながら取りこんだ音）
  env: null,
  sel: { start: 0, end: 0 },
  file: null,
  url: "",
  media: null,
  isVideo: false,
  trim: null,
  playing: false,
  recorder: null,
  photo: null, // 背景の写真 { src: canvas, w, h, href }（端末に残さない）
};

/* ---------- 見本の波形（音をえらぶ前） ---------- */

/** まだ音がないときの見本：声らしい山を2つ作る */
function demoSamples() {
  const rate = 8000;
  const n = rate * 2;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    const env = Math.exp(-(((t - 0.6) / 0.28) ** 2)) + 0.8 * Math.exp(-(((t - 1.35) / 0.32) ** 2));
    out[i] = env * Math.sin(t * 2 * Math.PI * 220) * (0.6 + 0.4 * Math.sin(t * 2 * Math.PI * 7));
  }
  return { samples: out, rate, start: 0.15, end: 1.85 };
}
const DEMO = demoSamples();

/** いまの設定での、山の高さ */
function currentAmps() {
  const { count, smooth } = state.look;
  if (!state.audio) return peaks(DEMO.samples, DEMO.rate, DEMO.start, DEMO.end, count, { smooth });
  return peaks(state.audio.samples, state.audio.rate, state.sel.start, state.sel.end, count, { smooth });
}

/* ---------- 見本を描く ---------- */

let frame = 0;
/** 見本を描きなおす（続けて呼ばれても1回にまとめる） */
function render() {
  if (frame) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    const scene = layout(state.look, currentAmps(), state.photo);
    const canvas = $("preview");
    const box = $("previewFrame").getBoundingClientRect();
    const fit = Math.min((box.width - 16) / scene.w, (box.height - 16) / scene.h);
    const k = Math.min(3, fit * (window.devicePixelRatio || 1));
    drawScene(canvas, scene, k);
    canvas.style.width = `${Math.round(scene.w * fit)}px`;
    canvas.style.height = `${Math.round(scene.h * fit)}px`;
    canvas.classList.toggle("is-clear", !scene.back && !scene.photo);
  });
}

/** 設定を1つ変えて、描きなおして、残す */
function setLook(key, value) {
  state.look[key] = value;
  render();
  saveLater();
}
let saveTimer = 0;
function saveLater() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => saveLook(state.look), 400);
}

/* ---------- 選ぶ部品（チップ・色） ---------- */

/** チップを並べる。items は [{ key, label }]。押すと onPick(key) */
function chips(box, items, current, onPick) {
  box.replaceChildren(
    ...items.map((item) => {
      const b = Object.assign(document.createElement("button"), { type: "button", className: "ls-chip", textContent: item.label });
      b.dataset.key = item.key;
      b.setAttribute("aria-pressed", String(item.key === current));
      b.addEventListener("click", () => {
        box.querySelectorAll(".ls-chip").forEach((c) => c.setAttribute("aria-pressed", String(c === b)));
        onPick(item.key);
      });
      return b;
    })
  );
}

/** 色の丸を並べる（最後に「自分の色」）。"" はすけた背景 */
function swatches(box, colors, current, onPick) {
  const items = colors.map((hex) => {
    const b = Object.assign(document.createElement("button"), { type: "button", className: `ls-swatch${hex ? "" : " is-none"}` });
    if (hex) b.style.setProperty("--swatch", hex);
    b.setAttribute("aria-label", hex || "すけた背景");
    b.dataset.hex = hex;
    b.addEventListener("click", () => pick(hex));
    return b;
  });
  const custom = Object.assign(document.createElement("label"), { className: "ls-swatch is-custom" });
  custom.setAttribute("aria-label", "自分の色");
  const input = Object.assign(document.createElement("input"), { type: "color" });
  input.addEventListener("input", () => pick(input.value));
  custom.append(input);
  box.replaceChildren(...items, custom);

  /** 選んだ色を見せて、知らせる */
  function pick(hex) {
    const known = colors.includes(hex);
    items.forEach((b) => b.setAttribute("aria-pressed", String(known && b.dataset.hex === hex)));
    custom.classList.toggle("is-selected", !known);
    if (!known) {
      custom.style.setProperty("--swatch", hex);
      input.value = hex;
    }
    onPick(hex);
  }
  // はじめの見せ方（知らせない）
  const known = colors.includes(current);
  items.forEach((b) => b.setAttribute("aria-pressed", String(known && b.dataset.hex === current)));
  if (!known && current) {
    custom.classList.add("is-selected");
    custom.style.setProperty("--swatch", current);
    input.value = current;
  }
}

/* ---------- 設定の画面 ---------- */

/** 形・言葉・色・使い道の欄を作る */
function buildControls() {
  const L = state.look;
  chips($("styleChips"), STYLES, L.style, (key) => {
    setLook("style", key);
    if (!isRound(key) && L.textPlace === "inside") L.textPlace = "below";
    buildPlaceChips();
    showRows();
  });
  for (const id of ["count", "thick", "smooth", "size", "textSize", "place", "veil"]) {
    const input = $(id);
    input.value = L[id];
    input.addEventListener("input", () => setLook(id, Number(input.value)));
  }
  chips($("alignChips"), [{ key: "center", label: "まん中から" }, { key: "bottom", label: "下から" }], L.align, (k) => setLook("align", k));
  chips($("capChips"), [{ key: "round", label: "まるい" }, { key: "butt", label: "かくばった" }], L.cap, (k) => setLook("cap", k));

  const word = $("word");
  const sub = $("sub");
  word.addEventListener("input", () => setLook("word", word.value));
  sub.addEventListener("input", () => setLook("sub", sub.value));
  // 言葉の例
  const ideas = Object.assign(document.createElement("div"), { className: "ls-chips" });
  ideas.replaceChildren(
    ...["うぶごえ", "ママ", "パパ", "ありがとう", "だいすき"].map((text) => {
      const b = Object.assign(document.createElement("button"), { type: "button", className: "ls-chip is-small", textContent: text });
      b.addEventListener("click", () => ((word.value = text), setLook("word", text)));
      return b;
    })
  );
  word.closest(".ls-field").after(ideas);
  buildDateIdeas();
  buildPlaceChips();
  chips($("fontChips"), FONTS, L.font, async (k) => {
    state.look.font = k;
    await loadFonts(k, `${L.word}${L.sub}`);
    setLook("font", k);
  });

  swatches($("colorSwatches"), COLORS, L.color, (hex) => setLook("color", hex));
  swatches($("backSwatches"), BACKS, L.back, (hex) => {
    setLook("back", hex);
    showRows();
  });

  $("photoFile").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) usePhoto(await imageOf(file).catch(() => null));
  });
  $("photoFrame").addEventListener("click", () => {
    const v = state.media;
    if (v?.videoWidth) usePhoto(v);
  });
  $("photoClear").addEventListener("click", () => usePhoto(null));

  chips($("presetChips"), PRESETS, L.preset, (k) => {
    setLook("preset", k);
    showRows();
  });

  // タブ
  document.querySelectorAll(".ls-tab[data-tab]").forEach((tab) =>
    tab.addEventListener("click", () => {
      document.querySelectorAll(".ls-tab[data-tab]").forEach((t) => t.setAttribute("aria-selected", String(t === tab)));
      document.querySelectorAll(".tab-body").forEach((b) => (b.hidden = b.dataset.body !== tab.dataset.tab));
    })
  );
  showRows();
}

/** 写真のファイルを読んで、描けるもの（img）にする */
function imageOf(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("image"));
    };
    img.src = url;
  });
}

/**
 * 写真（img か、動画の今の場面）を背景にする。null ではずす。
 * 待ち受けの高さ（2556）より大きい写真は、長い辺 2600 にちぢめて持つ（重くならないように）
 */
function usePhoto(source) {
  if (!source) {
    state.photo = null;
  } else {
    const iw = source.naturalWidth || source.videoWidth;
    const ih = source.naturalHeight || source.videoHeight;
    if (!iw || !ih) return;
    const k = Math.min(1, 2600 / Math.max(iw, ih));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(iw * k);
    canvas.height = Math.round(ih * k);
    canvas.getContext("2d").drawImage(source, 0, 0, canvas.width, canvas.height);
    if (source.src?.startsWith("blob:")) URL.revokeObjectURL(source.src);
    state.photo = { src: canvas, w: canvas.width, h: canvas.height, href: null };
  }
  showRows();
}

/** SVG に入れる写真の data URL（はじめて要るときに作る） */
function photoHref() {
  if (!state.photo) return null;
  state.photo.href ||= state.photo.src.toDataURL("image/jpeg", 0.9);
  return state.photo.href;
}

/** 言葉を置く所のチップ（まん中は、まる・ハートのときだけ） */
function buildPlaceChips() {
  const items = [
    { key: "below", label: "下" },
    { key: "above", label: "上" },
    ...(isRound(state.look.style) ? [{ key: "inside", label: "まん中" }] : []),
    { key: "none", label: "入れない" },
  ];
  chips($("placeChips"), items, state.look.textPlace, (k) => setLook("textPlace", k));
}

/** ひとことに入れる日付の例（きょう・ファイルの日付） */
function buildDateIdeas() {
  const fmt = (d) => `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
  const list = [{ label: `きょう ${fmt(new Date())}`, text: fmt(new Date()) }];
  if (state.file?.lastModified) {
    const d = new Date(state.file.lastModified);
    if (fmt(d) !== fmt(new Date())) list.push({ label: `ファイルの日付 ${fmt(d)}`, text: fmt(d) });
  }
  $("subIdeas").replaceChildren(
    ...list.map(({ label, text }) => {
      const b = Object.assign(document.createElement("button"), { type: "button", className: "ls-chip is-small", textContent: label });
      b.addEventListener("click", () => {
        const sub = $("sub");
        sub.value = sub.value ? `${text} ${sub.value.replace(/^\d{4}\.\d{2}\.\d{2}\s*/, "")}` : text;
        setLook("sub", sub.value);
      });
      return b;
    })
  );
}

/** 形・使い道に合わせて、出す欄を決める */
function showRows() {
  const L = state.look;
  $("alignRow").hidden = isRound(L.style);
  $("capRow").hidden = ["line", "fill", "dots"].includes(L.style);
  $("placeRow").hidden = L.preset !== "wallpaper";
  $("photoFrame").hidden = !(state.isVideo && state.media?.videoWidth);
  $("photoClear").hidden = !state.photo;
  $("veilRow").hidden = !state.photo;
  $("backHint").textContent = state.photo
    ? "写真の上に、えらんだ色を「うすく重ねる」の濃さで重ねます（すけた背景のときは白）。波形や言葉が読みやすくなります。"
    : "市松もようは、すけた背景（スタンプ向き）。";
  const p = PRESETS.find((x) => x.key === L.preset) || PRESETS[0];
  const hints = {
    wallpaper: "上の時計にかからない高さに置きます。「高さ」で上下に動かせます。",
    sticker: "LINE スタンプは 8・16・24・32・40 個で1組。1つずつ保存して、LINE Creators Market から出せます（まわり 10px はあけてあります）。",
    main: "スタンプの組の表紙になる画像です。",
    tab: "トークの中のタブに出る小さな画像です。文字は入りません。",
    square: "SNS や、写真としてプリントするときに。",
    wide: "フォトフレーム・名入れ・カードに。大きく印刷するなら SVG がくっきりします。",
  };
  $("useHint").textContent = hints[p.key] || "";
  const note = state.photo ? `${p.note}・写真の背景` : p.clear && !L.back ? `${p.note}・すけた背景` : p.note;
  $("previewNote").textContent = state.audio ? note : `${note}。いまは見本の波形です`;
  render();
}

/* ---------- 音をえらぶ ---------- */

/** 動画・音声の要素を作る（動画のときは画面に出す） */
function makeMedia(url, isVideo, withControls = false) {
  const el = document.createElement(isVideo ? "video" : "audio");
  el.src = url;
  el.preload = "auto";
  el.playsInline = true;
  el.setAttribute("playsinline", "");
  el.controls = withControls;
  const box = $("mediaBox");
  box.replaceChildren(el);
  box.hidden = !isVideo && !withControls;
  state.media = el;
  el.addEventListener("pause", () => stopPlay());
  if (isVideo) el.addEventListener("loadeddata", () => showRows(), { once: true }); // 「動画のこの場面」を出す
  return el;
}

/** ファイルを開いて、音を読む */
async function openFile(file) {
  stopPlay();
  if (state.url) URL.revokeObjectURL(state.url);
  state.file = file;
  state.url = URL.createObjectURL(file);
  state.isVideo = file.type.startsWith("video") || /\.(mov|mp4|m4v|webm)$/i.test(file.name);
  makeMedia(state.url, state.isVideo);
  $("capture").hidden = true;
  const big = file.size > 400 * 1024 * 1024;
  status(big ? "読みこみ中…（大きい動画は時間がかかります。読めないときは、写真アプリで短く切ってから選んでください）" : "読みこみ中…");
  try {
    const audio = await decodeFile(file);
    if (!audio.samples.length) throw new Error("empty");
    setAudio({ ...audio, offset: 0 });
  } catch {
    // そのままでは読めない形式：再生しながら取りこむ
    makeMedia(state.url, state.isVideo, true);
    $("capture").hidden = false;
    $("trimPanel").hidden = true;
    status("この形式はそのままでは読めませんでした。下の「再生して読みとる」を使ってください。");
  }
  buildDateIdeas();
}

/** 読めた音を使う：声の所を探して、切りぬく所を出す */
function setAudio(audio) {
  state.audio = audio;
  state.env = envelope(audio.samples, audio.rate, STEP);
  state.sel = findVoice(state.env, STEP);
  $("trimPanel").hidden = false;
  // つまみの指の受け口が重ならないよう、キャンバスを作りなおす
  const old = $("trim");
  const canvas = old.cloneNode(false);
  old.replaceWith(canvas);
  state.trim = createTrim(canvas, {
    env: state.env,
    step: STEP,
    start: state.sel.start,
    end: state.sel.end,
    onChange: (start, end, which) => {
      state.sel = { start, end };
      showSel();
      seek(which === "end" ? end : start);
      render();
    },
  });
  $("zoom").setAttribute("aria-pressed", "false");
  $("zoomLabel").textContent = "寄せて見る";
  showSel();
  seek(state.sel.start);
  $("savePng").disabled = false;
  $("saveSvg").disabled = false;
  $("savePngLabel").textContent = "画像を保存";
  status(`${audio.duration.toFixed(1)}秒の音を読みました。声のありそうな所を選んであります。つまみで、はじめとおわりを決めてください。`);
  showRows();
}

/** 秒 → 「1:02.3」 */
function fmtTime(t) {
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, "0")}`;
}

/** 使う所の時間を見せる（ファイルの時間で） */
function showSel() {
  const o = state.audio?.offset || 0;
  const { start, end } = state.sel;
  $("selText").textContent = `${fmtTime(start + o)}〜${fmtTime(end + o)}（${(end - start).toFixed(1)}秒）`;
}

/** 動画をその時間の場面にする（再生していないとき） */
function seek(t) {
  if (!state.media || state.playing) return;
  try {
    state.media.currentTime = t + (state.audio?.offset || 0);
  } catch {
    /* まだ読みこみ前 */
  }
}

/** 読みとりのお知らせ */
function status(text) {
  $("sourceStatus").textContent = text;
}

/* ---------- 聞く ---------- */

/** 使う所を聞く（もう一度押すと止める） */
function togglePlay() {
  if (state.playing) return stopPlay();
  const m = state.media;
  if (!m) return;
  const o = state.audio?.offset || 0;
  m.currentTime = state.sel.start + o;
  state.playing = true;
  $("playLabel").textContent = "とめる";
  m.play().catch(() => stopPlay());
  const tick = () => {
    if (!state.playing) return;
    const t = m.currentTime - o;
    state.trim?.setPlayhead(t);
    if (t >= state.sel.end || m.ended) return stopPlay();
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/** 聞くのを止める */
function stopPlay() {
  if (!state.playing) return;
  state.playing = false;
  state.media?.pause();
  state.trim?.setPlayhead(null);
  $("playLabel").textContent = "聞く";
}

/* ---------- その場で録音 ---------- */

/** 録音をはじめる／止める（60秒で自動で止まる） */
async function toggleRecord() {
  if (state.recorder) return state.recorder.stop();
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  } catch {
    status("マイクが使えませんでした。ブラウザの設定で、マイクを許可してください。");
    return;
  }
  const rec = new MediaRecorder(stream);
  const parts = [];
  const started = Date.now();
  rec.ondataavailable = (e) => e.data.size && parts.push(e.data);
  const timer = setInterval(() => {
    const sec = (Date.now() - started) / 1000;
    $("recLabel").textContent = `録音中 ${Math.floor(sec)}秒（押して止める）`;
    if (sec >= 60) rec.stop();
  }, 250);
  rec.onstop = () => {
    clearInterval(timer);
    stream.getTracks().forEach((t) => t.stop());
    state.recorder = null;
    $("recLabel").textContent = "その場で録音";
    $("rec").setAttribute("aria-pressed", "false");
    const type = rec.mimeType || parts[0]?.type || "audio/mp4";
    const ext = type.includes("webm") ? "webm" : type.includes("ogg") ? "ogg" : "m4a";
    openFile(new File(parts, `rec.${ext}`, { type, lastModified: Date.now() }));
  };
  state.recorder = rec;
  rec.start();
  $("rec").setAttribute("aria-pressed", "true");
  $("recLabel").textContent = "録音中 0秒（押して止める）";
}

/* ---------- 読めない形式：再生しながら取りこむ ---------- */

let capture = null;
/** 再生しながら取りこむ */
function startCapture() {
  const m = state.media;
  $("captureStart").hidden = true;
  $("captureStop").hidden = false;
  capture = captureFromElement(m, {
    maxSec: 30,
    onTick: (sec) => status(`読みとり中 ${sec.toFixed(1)}秒…（使いたい声が終わったら「ここでやめる」）`),
  });
  capture.finished.then((audio) => {
    capture = null;
    $("captureStart").hidden = false;
    $("captureStop").hidden = true;
    $("capture").hidden = true;
    // 取りこみに使った要素は音の行き先が変わっているので、作りなおす
    makeMedia(state.url, state.isVideo);
    if (audio.samples.length < audio.rate * 0.2) {
      $("capture").hidden = false;
      status("うまく読みとれませんでした。もう一度ファイルをえらんでください。");
      return;
    }
    setAudio({ ...audio, captured: true });
  });
}

/* ---------- 保存 ---------- */

/** できた絵を保存する */
async function save(kind) {
  const L = state.look;
  await loadFonts(L.font, `${L.word}${L.sub}`);
  const photo = state.photo && kind === "svg" ? { ...state.photo, href: photoHref() } : state.photo;
  const scene = layout(L, currentAmps(), photo);
  const title = [L.word, L.sub].filter(Boolean).join(" ") || NAMES.app;
  const result = kind === "svg" ? await saveSvg(scene, L.preset, title) : await savePng(scene, L.preset);
  const msg = {
    shared: "保存しました。",
    downloaded: "ダウンロードしました。LINE の中で開いているときは、右上のメニューから Safari などで開くと保存できます。",
    canceled: "",
  };
  $("saveStatus").textContent = msg[result] ?? "";
  $("saveStatus").classList.toggle("is-success", result !== "canceled");
}

/** 選んだ所の音を、元の細かさで切りぬいて保存する（読めないファイルで取りこんだ音は、取りこんだ音から） */
async function saveClip() {
  if (!state.audio) return;
  const note = $("wavStatus");
  const { start, end } = state.sel;
  $("saveWav").disabled = true;
  note.textContent = "音を切りぬいています…";
  try {
    let clip;
    try {
      if (state.audio.captured || !state.file) throw new Error("captured");
      clip = await decodeClip(state.file, start, end);
    } catch {
      clip = cutClip([state.audio.samples], state.audio.rate, start, end);
    }
    const result = await saveWav(clip);
    note.textContent = {
      shared: `${(end - start).toFixed(1)}秒の音を保存しました。`,
      downloaded: `${(end - start).toFixed(1)}秒の音をダウンロードしました。`,
      canceled: "選んだ所の音だけを、音のファイル（WAV）で残せます。",
    }[result];
  } catch {
    note.textContent = "音を保存できませんでした。";
  } finally {
    $("saveWav").disabled = false;
  }
}

/* ---------- はじめ ---------- */

function start() {
  buildControls();
  $("file").addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (file) openFile(file);
    e.target.value = "";
  });
  $("rec").addEventListener("click", toggleRecord);
  if (!window.MediaRecorder || !navigator.mediaDevices?.getUserMedia) $("rec").hidden = true;
  $("play").addEventListener("click", togglePlay);
  $("findVoice").addEventListener("click", () => {
    state.sel = findVoice(state.env, STEP);
    state.trim.set(state.sel.start, state.sel.end);
    showSel();
    seek(state.sel.start);
    render();
  });
  $("zoom").addEventListener("click", () => {
    const on = $("zoom").getAttribute("aria-pressed") !== "true";
    $("zoom").setAttribute("aria-pressed", String(on));
    $("zoomLabel").textContent = on ? "全体を見る" : "寄せて見る";
    state.trim.zoom(on);
  });
  document.querySelectorAll("[data-nudge]").forEach((b) =>
    b.addEventListener("click", () => {
      const { start: s, end: e } = state.sel;
      const by = Number(b.dataset.by);
      const sel = b.dataset.nudge === "start" ? [s + by, e] : [s, e + by];
      state.trim.set(...sel);
      state.sel = state.trim.selection;
      showSel();
      seek(b.dataset.nudge === "start" ? state.sel.start : state.sel.end);
      render();
    })
  );
  $("captureStart").addEventListener("click", startCapture);
  $("captureStop").addEventListener("click", () => capture?.stop());
  $("savePng").addEventListener("click", () => save("png"));
  $("saveSvg").addEventListener("click", () => save("svg"));
  $("saveWav").addEventListener("click", saveClip);
  window.addEventListener("resize", render);
  loadFonts(state.look.font).then(render);
  document.fonts?.ready.then(render);
}

start();
