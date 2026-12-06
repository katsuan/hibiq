// 波形の形を作る部品：山の高さ（0〜1 の並び）から、線や面の「道すじ」（SVG の path の d）を作る。
// キャンバスには Path2D で、SVG にはそのまま入れるので、どちらでも同じ形になる。
// 中身：STYLES（形の一覧）・buildWave（形 → 描く部品の並び）・isRound（丸い形か）
// 読む所：js/scene.js

/** 形の一覧（画面のチップの順）。round は丸い形（まん中に文字を入れられる） */
export const STYLES = [
  { key: "bars", label: "棒" },
  { key: "line", label: "線" },
  { key: "fill", label: "山" },
  { key: "dots", label: "点" },
  { key: "circle", label: "まる", round: true },
  { key: "heart", label: "ハート", round: true },
];

/** 丸い形（まる・ハート）か */
export function isRound(style) {
  return STYLES.find((s) => s.key === style)?.round === true;
}

const f = (n) => (Math.round(n * 10) / 10).toString(); // 道すじの数は 0.1 まで（ファイルを軽く）

/**
 * 山の高さ amps を、box（{x, y, w, h}）の中に style の形で並べる。
 * opt：thick（太さ 0〜1。棒のすきまの少なさ）・align（"center" 上下に広がる／"bottom" 下からのびる）・cap（"round" 丸い先／"butt" 角）
 * 返すのは [{ d, mode: "stroke" | "fill", width, cap }]
 */
export function buildWave(amps, style, box, opt = {}) {
  const o = { thick: 0.55, align: "center", cap: "round", ...opt };
  switch (style) {
    case "line":
      return line(amps, box, o);
    case "fill":
      return fill(amps, box, o);
    case "dots":
      return dots(amps, box, o);
    case "circle":
      return radial(amps, box, o, circlePoints);
    case "heart":
      return radial(amps, box, o, heartPoints);
    default:
      return bars(amps, box, o);
  }
}

/** 棒：1本ずつの縦線。丸い先のときは、先の丸みの分だけ短くして、高さを box に収める */
function bars(amps, box, o) {
  const n = amps.length;
  const slot = box.w / n;
  const width = Math.max(0.5, slot * (0.15 + o.thick * 0.8));
  const capPad = o.cap === "round" ? width / 2 : 0;
  const cy = box.y + box.h / 2;
  const bottom = box.y + box.h;
  let d = "";
  amps.forEach((a, i) => {
    const x = box.x + slot * (i + 0.5);
    const h = Math.max(width, a * box.h);
    let y1;
    let y2;
    if (o.align === "bottom") {
      y2 = bottom - capPad;
      y1 = bottom - h + capPad;
    } else {
      y1 = cy - h / 2 + capPad;
      y2 = cy + h / 2 - capPad;
    }
    if (y2 - y1 < 0.01) y1 = y2 - 0.01; // 短すぎても点として見えるように
    d += `M${f(x)} ${f(y1)}L${f(x)} ${f(y2)}`;
  });
  return [{ d, mode: "stroke", width, cap: o.cap }];
}

/** 線：上・下と交互にゆれる1本の線（声の線らしく）。両はしはまん中にもどす */
function line(amps, box, o) {
  const n = amps.length;
  const cy = box.y + box.h / 2;
  const width = Math.max(1, box.h * (0.008 + o.thick * 0.03));
  const half = box.h / 2 - width / 2;
  const pts = [[box.x, cy]];
  amps.forEach((a, i) => {
    const sign = i % 2 === 0 ? -1 : 1;
    const x = box.x + (box.w * (i + 0.5)) / n;
    const y = o.align === "bottom" ? box.y + box.h - width / 2 - a * (box.h - width) : cy + sign * a * half;
    pts.push([x, y]);
  });
  pts.push([box.x + box.w, o.align === "bottom" ? box.y + box.h - width / 2 : cy]);
  return [{ d: smoothPath(pts, false, { y: box.y + width / 2, h: box.h - width }), mode: "stroke", width, cap: "round" }];
}

/** 山：上の輪かく（と、まん中のときは下に写した輪かく）でかこんだ面 */
function fill(amps, box, o) {
  const n = amps.length;
  const cy = box.y + box.h / 2;
  const bottom = box.y + box.h;
  const xs = amps.map((_, i) => box.x + (box.w * (i + 0.5)) / n);
  const minH = box.h * 0.01;
  if (o.align === "bottom") {
    const top = [[box.x, bottom], ...amps.map((a, i) => [xs[i], bottom - Math.max(minH, a * box.h)]), [box.x + box.w, bottom]];
    return [{ d: smoothPath(top, false, box) + "Z", mode: "fill" }];
  }
  const top = [[box.x, cy], ...amps.map((a, i) => [xs[i], cy - Math.max(minH, (a * box.h) / 2)]), [box.x + box.w, cy]];
  const under = top.slice(1, -1).reverse().map(([x, y]) => [x, cy + (cy - y)]);
  return [{ d: smoothPath([...top, ...under, top[0]], false, box) + "Z", mode: "fill" }];
}

/** 点：たての列ごとに、大きさの分だけ丸を積む */
function dots(amps, box, o) {
  const n = amps.length;
  const slot = box.w / n;
  const r = Math.max(0.5, (slot * (0.25 + o.thick * 0.7)) / 2);
  const rows = Math.max(1, Math.floor(box.h / slot));
  const cy = box.y + box.h / 2;
  let d = "";
  amps.forEach((a, i) => {
    const x = box.x + slot * (i + 0.5);
    const k = Math.max(1, Math.round(a * rows));
    for (let j = 0; j < k; j++) {
      const y = o.align === "bottom" ? box.y + box.h - slot * (j + 0.5) : cy + (j - (k - 1) / 2) * slot;
      d += `M${f(x - r)} ${f(y)}a${f(r)} ${f(r)} 0 1 0 ${f(r * 2)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-r * 2)} 0Z`;
    }
  });
  return [{ d, mode: "fill" }];
}

/**
 * 丸い形：輪かく（まる・ハート）にそって、外へのびる棒をならべる。
 * points(n) は輪かくの上の n 個の点と外向きの向きを返す（大きさは何でもよい。いちばん外が inner になるよう縮める）。
 */
function radial(amps, box, o, points) {
  const n = amps.length;
  const side = Math.min(box.w, box.h);
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  const { list, length: around } = points(n);
  const inner = side * 0.3; // 輪かくのいちばん外の所の、真ん中からのきょり
  const reach = side / 2 - inner; // 棒ののびる長さのいちばん長いとき
  const far = Math.max(...list.map(([px, py]) => Math.hypot(px, py))); // 輪かくのいちばん外（ハートは横のふくらみ）
  const k = inner / far;
  const width = Math.max(0.5, ((around * k) / n) * (0.15 + o.thick * 0.75));
  const capPad = o.cap === "round" ? width / 2 : 0;
  let d = "";
  list.forEach(([px, py, nx, ny], i) => {
    const len = Math.max(width, amps[i] * reach * 0.95);
    const x0 = cx + px * k + nx * capPad;
    const y0 = cy + py * k + ny * capPad;
    const x1 = cx + px * k + nx * Math.max(capPad + 0.01, len - capPad);
    const y1 = cy + py * k + ny * Math.max(capPad + 0.01, len - capPad);
    d += `M${f(x0)} ${f(y0)}L${f(x1)} ${f(y1)}`;
  });
  return [{ d, mode: "stroke", width, cap: o.cap }];
}

/** まるの輪かく：半径 1 の円を上から右回りに n 等分 */
function circlePoints(n) {
  const list = [];
  for (let i = 0; i < n; i++) {
    const t = -Math.PI / 2 + (Math.PI * 2 * i) / n;
    list.push([Math.cos(t), Math.sin(t), Math.cos(t), Math.sin(t)]);
  }
  return { list, length: Math.PI * 2 };
}

/** ハートの輪かく：よく知られたハートの式を、同じ間かくで n 個に分ける（外向きの向きつき） */
function heartPoints(n) {
  const fine = 1200;
  const raw = [];
  for (let i = 0; i <= fine; i++) {
    const t = (Math.PI * 2 * i) / fine;
    // 上のへこみ（t=0）から右回り。y は下向きにするので符号を変える
    raw.push([16 * Math.sin(t) ** 3, -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))]);
  }
  // 上下のまん中を 0 に
  const ys = raw.map((p) => p[1]);
  const mid = (Math.min(...ys) + Math.max(...ys)) / 2;
  raw.forEach((p) => (p[1] -= mid));
  const acc = [0];
  for (let i = 1; i < raw.length; i++) acc.push(acc[i - 1] + Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]));
  const total = acc[acc.length - 1];
  const list = [];
  let j = 0;
  for (let i = 0; i < n; i++) {
    const want = (total * (i + 0.5)) / n;
    while (j < acc.length - 2 && acc[j + 1] < want) j++;
    const [x, y] = raw[j];
    const [x2, y2] = raw[j + 1];
    const t = (want - acc[j]) / Math.max(1e-6, acc[j + 1] - acc[j]);
    const dx = x2 - x;
    const dy = y2 - y;
    // 棒は真ん中から外へまっすぐ（輪かくの向きに合わせると、へこみ・先で棒が交わるため）
    const px = x + dx * t;
    const py = y + dy * t;
    const rl = Math.hypot(px, py) || 1;
    list.push([px, py, px / rl, py / rl]);
  }
  return { list, length: total };
}

/**
 * 点をなめらかにつなぐ道すじ（Catmull-Rom を3次ベジェにかえる）。
 * box（{ y, h }）を渡すと、曲がりの手がかり（制御点）を上下その中に収める（曲線は制御点の内側を通るので、はみ出さない）
 */
function smoothPath(pts, closed, box) {
  const clampY = box ? (y) => Math.min(box.y + box.h, Math.max(box.y, y)) : (y) => y;
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  const at = (i) => pts[closed ? (i + pts.length) % pts.length : Math.max(0, Math.min(pts.length - 1, i))];
  const last = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < last; i++) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, clampY(p1[1] + (p2[1] - p0[1]) / 6)];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, clampY(p2[1] - (p3[1] - p1[1]) / 6)];
    d += `C${f(c1[0])} ${f(c1[1])} ${f(c2[0])} ${f(c2[1])} ${f(p2[0])} ${f(p2[1])}`;
  }
  return d;
}
