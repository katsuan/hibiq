// できあがりの絵を組み立てる部品：使い道（待ち受け・スタンプなど）の大きさに、波形と言葉を並べ、
// キャンバスに描く（drawScene）・SVG の文字にする（sceneSvg）。どちらも同じ並べ方（layout）から作る。
// 中身：PRESETS・FONTS・COLORS・BACKS・layout・coverRect・drawScene・sceneSvg・loadFonts
// 読む所：app.js・js/export.js

import { buildWave, isRound } from "./shapes.js?v=202612062037";

/**
 * 使い道ごとの大きさ。safe は文字や波形を置かない余白（LINE スタンプは 10px）。
 * wallpaper は iPhone の画面（1179×2556）。上の時計の所をよけて、place（0〜1）の高さに置く。
 */
export const PRESETS = [
  { key: "wallpaper", label: "待ち受け", w: 1179, h: 2556, note: "スマホの画面（1179×2556）" },
  { key: "sticker", label: "スタンプ", w: 370, h: 320, safe: 10, clear: true, note: "LINE スタンプ（370×320）" },
  { key: "main", label: "メイン画像", w: 240, h: 240, safe: 10, clear: true, note: "LINE スタンプのメイン画像（240×240）" },
  { key: "tab", label: "タブ画像", w: 96, h: 74, safe: 2, clear: true, noText: true, note: "LINE スタンプのトークのタブ（96×74・文字なし）" },
  { key: "square", label: "正方形", w: 1080, h: 1080, note: "SNS・プリント（1080×1080）" },
  { key: "wide", label: "横長", w: 1800, h: 720, note: "フォトフレーム・名入れ（1800×720）" },
];

/** 言葉の字（Google Fonts。index.html で読む） */
export const FONTS = [
  { key: "round", label: "まる", family: "M PLUS Rounded 1c", weight: 800 },
  { key: "hand", label: "てがき", family: "Yomogi", weight: 400 },
  { key: "mincho", label: "明朝", family: "Shippori Mincho", weight: 600 },
  { key: "pop", label: "ポップ", family: "Mochiy Pop One", weight: 400 },
];

/** 波形の色 */
export const COLORS = ["#2f3a6b", "#e0607e", "#ef8354", "#d9a514", "#3a9d8f", "#6b8fd6", "#1f1f24", "#ffffff"];

/** 背景（"" はすけた背景） */
export const BACKS = ["", "#ffffff", "#fbf6ee", "#fde8ea", "#e8f1f8", "#1d2340", "#111114"];

/** 字が読みこまれるのを待つ（キャンバスは、読みこむ前の字で描いてしまうため） */
export async function loadFonts(fontKey, text) {
  const font = FONTS.find((x) => x.key === fontKey) || FONTS[0];
  if (!document.fonts?.load) return;
  try {
    await document.fonts.load(`${font.weight} 40px "${font.family}"`, text || "あ");
  } catch {
    /* 読めなくても、ほかの字で描く */
  }
}

let measureCtx;
/** 文字の幅を測る（size px・font のとき） */
function measure(text, size, font) {
  measureCtx ||= document.createElement("canvas").getContext("2d");
  measureCtx.font = `${font.weight} ${size}px "${font.family}", sans-serif`;
  return measureCtx.measureText(text).width;
}

/** 幅 maxW に収まる字の大きさ（want より大きくしない） */
function fitSize(text, want, maxW, font) {
  if (!text) return want;
  const w = measure(text, want, font);
  return w > maxW ? Math.max(8, Math.floor((want * maxW) / w)) : want;
}

/** 写真（iw×ih）を、W×H をすきまなくおおう大きさで、まん中に置く所（はみ出した所は切れる） */
export function coverRect(iw, ih, W, H) {
  const k = Math.max(W / iw, H / ih);
  const w = iw * k;
  const h = ih * k;
  return { x: (W - w) / 2, y: (H - h) / 2, w, h };
}

/**
 * 並べ方を決める。s は設定（app.js の state.look）、amps は山の高さ。
 * photo は背景の写真（{ src: 描けるもの, w, h, href?: SVG に入れる data URL }）。ないときは色の背景。
 * 返すのは { w, h, back, photo?, veil?, items: [{ type: "wave", parts, color } | { type: "text", text, x, y, size, font, color, alpha }] }
 * photo があるときは、写真の上に veil（背景の色。すけた背景なら白）を s.veil の濃さで重ねる
 */
export function layout(s, amps, photo = null) {
  const p = PRESETS.find((x) => x.key === s.preset) || PRESETS[0];
  const font = FONTS.find((x) => x.key === s.font) || FONTS[0];
  const { w: W, h: H } = p;
  // すけた背景は、待ち受けでは白にする（待ち受けがすけると黒く見えるため）
  const back = s.back === "" && p.key === "wallpaper" ? "#ffffff" : s.back;
  const round = isRound(s.style);
  const main = p.noText ? "" : (s.word || "").trim();
  const sub = p.noText ? "" : (s.sub || "").trim();
  const textPlace = s.textPlace === "inside" && !round ? "below" : s.textPlace;
  const showText = textPlace !== "none" && (main || sub);

  // 置ける所（inner）。待ち受けは横 84%・高さ 34% の帯を place の高さに
  const safe = p.safe ?? Math.round(Math.min(W, H) * 0.08);
  let inner;
  if (p.key === "wallpaper") {
    const bandH = H * 0.34;
    const cy = H * (0.4 + 0.4 * (s.place ?? 0.55));
    inner = { x: W * 0.08, y: Math.min(H - bandH - H * 0.05, Math.max(H * 0.3, cy - bandH / 2)), w: W * 0.84, h: bandH };
  } else {
    inner = { x: safe, y: safe, w: W - safe * 2, h: H - safe * 2 };
  }

  const scale = s.size ?? 1; // 波形の大きさ（0.5〜1）
  // 言葉の大きさ：横幅の 16%（横長でも大きくなりすぎないよう、高さの 20% まで）
  let mainSize = Math.round(Math.min(inner.w * 0.16, inner.h * 0.2) * (s.textSize ?? 1));
  let subSize = Math.round(mainSize * 0.42);
  const items = [];

  // 文字（上・下に置くとき）の高さを先に決める
  let textH = 0;
  const gap = Math.round(mainSize * 0.45);
  if (showText && textPlace !== "inside") {
    mainSize = fitSize(main, mainSize, inner.w, font);
    subSize = fitSize(sub, Math.max(10, subSize), inner.w, font);
    textH = (main ? mainSize * 1.15 : 0) + (sub ? subSize * 1.4 : 0) + gap;
  }

  // 波形の大きさ
  const room = { w: inner.w, h: Math.max(inner.h * 0.3, inner.h - textH) };
  let box;
  if (round) {
    const side = Math.min(room.w, room.h) * scale;
    box = { w: side, h: side };
  } else {
    const wantH = p.key === "wide" ? room.h : Math.min(room.h, room.w * (p.key === "wallpaper" ? 0.42 : 0.5));
    box = { w: room.w * scale, h: wantH * scale };
  }
  const total = box.h + textH;
  const top = inner.y + (inner.h - total) / 2;
  const waveY = textPlace === "above" ? top + textH : top;
  box.x = (W - box.w) / 2;
  box.y = waveY;
  items.push({ type: "wave", parts: buildWave(amps, s.style, box, { thick: s.thick, align: s.align, cap: s.cap }), color: s.color });

  if (showText) {
    const cx = W / 2;
    const textItem = (text, y, size, alpha) => ({ type: "text", text, x: cx, y, size, font, color: s.textColor || s.color, alpha });
    if (textPlace === "inside") {
      const r = Math.min(box.w, box.h) * 0.3; // shapes.js の radial の inner と同じ（輪かくのいちばん外）
      // ハートは下がすぼまるので、字を小さく・少し上に
      const heart = s.style === "heart";
      const room = r * (heart ? 1.15 : 1.5);
      const mS = fitSize(main, Math.round(r * (heart ? 0.42 : 0.55)), room, font);
      const sS = fitSize(sub, Math.round(r * (heart ? 0.17 : 0.22)), room, font);
      const cy = box.y + box.h / 2 - (heart ? r * 0.12 : 0);
      if (main && sub) {
        items.push(textItem(main, cy - sS * 0.55, mS, 1));
        items.push(textItem(sub, cy + mS * 0.5 + sS * 0.1, sS, 0.75));
      } else if (main) items.push(textItem(main, cy, mS, 1));
      else items.push(textItem(sub, cy, sS, 0.75));
    } else {
      let y = textPlace === "above" ? top : box.y + box.h + gap;
      if (main) {
        items.push(textItem(main, y + mainSize * 0.58, mainSize, 1));
        y += mainSize * 1.15;
      }
      if (sub) items.push(textItem(sub, y + subSize * 0.7, subSize, 0.75));
    }
  }
  if (photo) {
    return {
      w: W,
      h: H,
      back: "",
      photo: { src: photo.src, href: photo.href, ...coverRect(photo.w, photo.h, W, H) },
      veil: { color: s.back || "#ffffff", alpha: s.veil ?? 0.3 },
      items,
    };
  }
  return { w: W, h: H, back, items };
}

/** 並べ方 scene をキャンバスに描く（キャンバスの大きさも合わせる）。k は何倍で描くか（見本を小さく・くっきり描くため） */
export function drawScene(canvas, scene, k = 1) {
  const cw = Math.max(1, Math.round(scene.w * k));
  const ch = Math.max(1, Math.round(scene.h * k));
  if (canvas.width !== cw) canvas.width = cw;
  if (canvas.height !== ch) canvas.height = ch;
  const ctx = canvas.getContext("2d");
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, cw, ch);
  ctx.setTransform(cw / scene.w, 0, 0, ch / scene.h, 0, 0);
  if (scene.back) {
    ctx.fillStyle = scene.back;
    ctx.fillRect(0, 0, scene.w, scene.h);
  }
  if (scene.photo) {
    const { src, x, y, w, h } = scene.photo;
    ctx.drawImage(src, x, y, w, h);
    if (scene.veil?.alpha > 0) {
      ctx.globalAlpha = scene.veil.alpha;
      ctx.fillStyle = scene.veil.color;
      ctx.fillRect(0, 0, scene.w, scene.h);
      ctx.globalAlpha = 1;
    }
  }
  for (const item of scene.items) {
    if (item.type === "wave") {
      for (const part of item.parts) {
        const path = new Path2D(part.d);
        if (part.mode === "fill") {
          ctx.fillStyle = item.color;
          ctx.fill(path);
        } else {
          ctx.strokeStyle = item.color;
          ctx.lineWidth = part.width;
          ctx.lineCap = part.cap || "round";
          ctx.lineJoin = "round";
          ctx.stroke(path);
        }
      }
    } else {
      ctx.globalAlpha = item.alpha ?? 1;
      ctx.fillStyle = item.color;
      ctx.font = `${item.font.weight} ${item.size}px "${item.font.family}", sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(item.text, item.x, item.y);
      ctx.globalAlpha = 1;
    }
  }
}

const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

/** 並べ方 scene を SVG の文字にする（印刷・名入れなど、大きくしてもぼやけない用） */
export function sceneSvg(scene, title = "") {
  const out = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${scene.w} ${scene.h}" width="${scene.w}" height="${scene.h}">`];
  if (title) out.push(`<title>${esc(title)}</title>`);
  if (scene.back) out.push(`<rect width="100%" height="100%" fill="${scene.back}"/>`);
  if (scene.photo?.href) {
    const { href, x, y, w, h } = scene.photo;
    out.push(`<image href="${href}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" preserveAspectRatio="none"/>`);
    if (scene.veil?.alpha > 0) out.push(`<rect width="100%" height="100%" fill="${scene.veil.color}" fill-opacity="${scene.veil.alpha}"/>`);
  }
  for (const item of scene.items) {
    if (item.type === "wave") {
      for (const part of item.parts) {
        out.push(
          part.mode === "fill"
            ? `<path d="${part.d}" fill="${item.color}"/>`
            : `<path d="${part.d}" fill="none" stroke="${item.color}" stroke-width="${part.width.toFixed(2)}" stroke-linecap="${part.cap || "round"}" stroke-linejoin="round"/>`
        );
      }
    } else {
      out.push(
        `<text x="${item.x.toFixed(1)}" y="${item.y.toFixed(1)}" font-family="'${item.font.family}', sans-serif" font-weight="${item.font.weight}" font-size="${item.size}" fill="${item.color}"${item.alpha < 1 ? ` fill-opacity="${item.alpha}"` : ""} text-anchor="middle" dominant-baseline="central">${esc(item.text)}</text>`
      );
    }
  }
  out.push("</svg>");
  return out.join("");
}
