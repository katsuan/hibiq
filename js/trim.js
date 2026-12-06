// 切りぬく部品：ファイル全体の音の大きさを横長に描き、使う所（はじめ・おわり）を指で動かして決める。
// 中身：createTrim（キャンバスと設定を受けて、描く・指で動かす・見る範囲を寄せる）
// 読む所：app.js

const HANDLE_HIT = 28; // つまみをつかめる幅（px）
const MIN_LEN = 0.1; // いちばん短い長さ（秒）

/**
 * canvas：描く所。env：区切りごとの大きさ（audio.js の envelope）。step：区切りの秒。
 * onChange(start, end, which) は動かしている間ずっと呼ばれる（which は "start" | "end"）。onEnd は指をはなしたとき。
 */
export function createTrim(canvas, { env, step, start, end, onChange, onEnd }) {
  const total = env.length * step;
  let sel = { start, end };
  let view = { from: 0, to: total };
  let playhead = null;
  let drag = null;

  const accent = () => getComputedStyle(canvas).getPropertyValue("--trim-accent").trim() || "#2f3a6b";
  const ink = () => getComputedStyle(canvas).getPropertyValue("--trim-ink").trim() || "#9aa0b4";

  /** 秒 → 横の位置（CSS の px） */
  const toX = (t, w) => ((t - view.from) / (view.to - view.from)) * w;
  /** 横の位置 → 秒 */
  const toT = (x, w) => view.from + (x / w) * (view.to - view.from);

  /** 全体を描きなおす */
  function draw() {
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * dpr)) canvas.width = Math.round(w * dpr);
    if (canvas.height !== Math.round(h * dpr)) canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    let top = 0;
    const a = Math.floor(view.from / step);
    const b = Math.ceil(view.to / step);
    for (let i = a; i < b; i++) if (env[i] > top) top = env[i];
    const cols = Math.max(1, Math.floor(w / 3));
    const x0 = toX(sel.start, w);
    const x1 = toX(sel.end, w);
    for (let c = 0; c < cols; c++) {
      const t0 = view.from + ((view.to - view.from) * c) / cols;
      const t1 = view.from + ((view.to - view.from) * (c + 1)) / cols;
      let v = 0;
      for (let i = Math.floor(t0 / step); i <= Math.floor(t1 / step) && i < env.length; i++) v = Math.max(v, env[i] || 0);
      const bh = Math.max(2, top > 0 ? Math.sqrt(v / top) * (h - 16) : 2);
      const x = c * 3 + 1;
      ctx.fillStyle = x >= x0 && x <= x1 ? accent() : ink();
      ctx.globalAlpha = x >= x0 && x <= x1 ? 1 : 0.45;
      ctx.fillRect(x, (h - bh) / 2, 2, bh);
    }
    ctx.globalAlpha = 1;
    // 使う所のわく・つまみ
    ctx.strokeStyle = accent();
    ctx.lineWidth = 2;
    ctx.strokeRect(x0, 1, Math.max(1, x1 - x0), h - 2);
    for (const x of [x0, x1]) {
      ctx.fillStyle = accent();
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(x - 5, h / 2 - 16, 10, 32, 5) : ctx.rect(x - 5, h / 2 - 16, 10, 32);
      ctx.fill();
    }
    if (playhead != null) {
      const px = toX(playhead, w);
      ctx.fillStyle = ink();
      ctx.fillRect(px - 1, 0, 2, h);
    }
  }

  canvas.addEventListener("pointerdown", (event) => {
    const r = canvas.getBoundingClientRect();
    const x = event.clientX - r.left;
    const d0 = Math.abs(x - toX(sel.start, r.width));
    const d1 = Math.abs(x - toX(sel.end, r.width));
    // 近いほうのつまみ。どちらも遠く、使う所の中なら、まるごと動かす
    if (Math.min(d0, d1) > HANDLE_HIT && x > toX(sel.start, r.width) && x < toX(sel.end, r.width)) {
      drag = { which: "move", from: toT(x, r.width), sel: { ...sel } };
    } else {
      drag = { which: d0 <= d1 ? "start" : "end" };
      move(event);
    }
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener("pointermove", (event) => drag && move(event));
  const up = () => {
    if (!drag) return;
    drag = null;
    onEnd?.(sel.start, sel.end);
  };
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", up);

  /** 指の位置に合わせて、つまみ（か使う所まるごと）を動かす */
  function move(event) {
    const r = canvas.getBoundingClientRect();
    const t = Math.max(0, Math.min(total, toT(event.clientX - r.left, r.width)));
    if (drag.which === "move") {
      const len = drag.sel.end - drag.sel.start;
      const s = Math.max(0, Math.min(total - len, drag.sel.start + t - drag.from));
      sel = { start: s, end: s + len };
      onChange?.(sel.start, sel.end, "start");
    } else if (drag.which === "start") {
      sel.start = Math.min(t, sel.end - MIN_LEN);
      onChange?.(sel.start, sel.end, "start");
    } else {
      sel.end = Math.max(t, sel.start + MIN_LEN);
      onChange?.(sel.start, sel.end, "end");
    }
    draw();
  }

  new ResizeObserver(draw).observe(canvas);

  return {
    draw,
    get selection() {
      return { ...sel };
    },
    /** 使う所を決める（ボタンから） */
    set(start2, end2) {
      sel = { start: Math.max(0, start2), end: Math.min(total, Math.max(end2, start2 + MIN_LEN)) };
      draw();
    },
    /** 見る範囲を、使う所のまわりに寄せる（on）／全体にもどす */
    zoom(on) {
      if (on) {
        const pad = Math.max(0.3, (sel.end - sel.start) * 0.6);
        view = { from: Math.max(0, sel.start - pad), to: Math.min(total, sel.end + pad) };
      } else view = { from: 0, to: total };
      draw();
    },
    /** 再生している所の線（null で消す） */
    setPlayhead(t) {
      playhead = t;
      draw();
    },
  };
}
