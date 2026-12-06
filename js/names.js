// ひびく：画面・保存するファイルに出す名前。名前はここにだけ書き、ほかは NAMES から読む
// 直書きがないかは q-dev の test/service-names.test.mjs が見る（決まりは q-oqrn の docs/structure.md「表示に出すサービスの名前」）
// HTML の <title>・見出し・OGP・manifest は JS を待たずに出すので直書き（名前を変えるときは README の「名前を変えるとき」）
// 読む所：app.js・js/export.js

// <service-names>
export const NAMES = {
  app: "ひびく",
  en: "HibiQ"
};
// </service-names>

/** 保存するファイルの名前の頭（例：hibiq-sticker-20261205.png） */
export const FILE_PREFIX = "hibiq";
