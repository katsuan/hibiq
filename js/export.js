// できた絵・切りぬいた音を端末に残す部品：PNG を「共有（写真に保存）」か「ダウンロード」、SVG・WAV も同じ渡し方で。
// 中身：savePng・saveSvg・saveWav・fileName
// 読む所：app.js

import { FILE_PREFIX } from "./names.js?v=202612062037";
import { drawScene, sceneSvg } from "./scene.js?v=202612062037";
import { encodeWav } from "./audio.js?v=202612062037";

/** 保存するファイルの名前（例：hibiq-sticker-20261205.png） */
export function fileName(preset, ext) {
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  return `${FILE_PREFIX}-${preset}-${ymd}.${ext}`;
}

/** ファイルを共有のシートで渡す（写真に保存できる）。共有できない端末はダウンロード。返すのは "shared" | "downloaded" | "canceled" */
async function hand(file) {
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return "shared";
    } catch (error) {
      if (error?.name === "AbortError") return "canceled";
    }
  }
  const url = URL.createObjectURL(file);
  const a = Object.assign(document.createElement("a"), { href: url, download: file.name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return "downloaded";
}

/** scene を元の大きさの PNG にして渡す */
export async function savePng(scene, preset) {
  const canvas = document.createElement("canvas");
  drawScene(canvas, scene);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  return hand(new File([blob], fileName(preset, "png"), { type: "image/png" }));
}

/** scene を SVG にして渡す（背景の写真は、scene.photo.href の data URL を中に入れる） */
export function saveSvg(scene, preset, title) {
  const text = sceneSvg(scene, title);
  return hand(new File([text], fileName(preset, "svg"), { type: "image/svg+xml" }));
}

/** 切りぬいた音（{ channels, rate }）を WAV にして渡す（例：hibiq-voice-20261205.wav） */
export function saveWav(clip) {
  const bytes = encodeWav(clip.channels, clip.rate);
  return hand(new File([bytes], fileName("voice", "wav"), { type: "audio/wav" }));
}
