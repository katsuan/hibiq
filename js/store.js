// 端末に残すもの：絵の形の設定だけ（localStorage の hibiq:look）。音・動画・言葉・背景の写真は残さない。
// 中身：DEFAULT_LOOK・loadLook・saveLook
// 読む所：app.js

const KEY = "hibiq:look";

/** はじめの設定 */
export const DEFAULT_LOOK = {
  style: "bars",
  count: 64, // 棒の本数（こまかさ）
  thick: 0.55, // 太さ
  smooth: 0.2, // なめらかさ
  align: "center",
  cap: "round",
  color: "#2f3a6b",
  textColor: "",
  back: "",
  preset: "sticker",
  font: "round",
  textPlace: "below",
  textSize: 1,
  size: 1,
  place: 0.55, // 待ち受けの高さ（0 上〜1 下）
  veil: 0.3, // 写真を背景にしたとき、上に重ねる背景の色の濃さ（写真そのものは残さない）
  word: "",
  sub: "",
};

/** 残した設定を読む（形が合わない所は、はじめの設定で埋める） */
export function loadLook() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || "{}");
    const look = { ...DEFAULT_LOOK };
    for (const k of Object.keys(DEFAULT_LOOK)) {
      if (k === "word" || k === "sub") continue; // 言葉は残さない
      if (typeof saved[k] === typeof DEFAULT_LOOK[k]) look[k] = saved[k];
    }
    return look;
  } catch {
    return { ...DEFAULT_LOOK };
  }
}

/** 設定を残す（言葉は入れない） */
export function saveLook(look) {
  try {
    const { word, sub, ...rest } = look;
    localStorage.setItem(KEY, JSON.stringify(rest));
  } catch {
    /* 残せなくても使える */
  }
}
