# CORE-DECK — AI へのルール

> スマホ縦画面（390×844）でガチャガチャ触って楽しむ、完全オリジナルデザインの **3D メカコックピット＆パーツ整備トイ／シミュレーター**。

## コマンド
- `npm run dev` — 開発サーバー
- `npm run typecheck` — 型チェックのみ
- `npm run build` — 型チェック + 本番ビルド（作業の区切りごとに必ず通す）
- `npm run preview` — 本番ビルドプレビュー

## 構成（どこに何があるか）
- `docs/PLAN.md` — 合意済み要件 v1・Phase 1〜4 ロードマップ・検証計測数値
- `index.html` — スマホ縦画面最優先（390×844）／PC ワイド対応の1行スリムヘッダ＆格納式メニューシェル（左右端タブ廃止）
- `src/style.css` — 工業計器調レスポンシブオーバーレイ（1行 `#top-bar`・格納式 `#hud-drawer`・マルチタッチ対応）
- `src/core/types.ts` — 状態（`hapticsEnabled` 含む）・イベント（スピナー／各ディテント刻み含む）・コア定義型
- `src/core/constants.ts` — コア3種・自由カメラ制限/既定ズーム・ハンドスピナー摩擦＆最高回転数の定数集
- `src/core/engine.ts` — DOM 非依存コックピット状態機械（起動シーケンス・過熱・故障・復旧・開閉両対応スピナーリボルバー・ディテント刻みイベント）
- `src/audio/soundEngine.ts` — マスターコンプレッサー・iOS/Android初回アンロック保証・Android振動＆iOS Taptic Engineフォールバック・連続ベアリング回転音（`シャーッ`）・各種カチカチ音
- `src/scene/textures.ts` — プロシージャル PBR 風 Canvas テクスチャ（金属・警告縞・銘板・ガラス亀裂・装甲ハッチ・目盛）＋ライブ CRT/ワイド HUD/バイザー/パスコード LCD/角膜スキャナー描画
- `src/scene/parts.ts` — 高精細 3D ハードウェア部品キット（ジュエル LED・墨入れエッジ線・航空機ガード付トグル・ミサイルカバー IGN・マッシュルームボタン・コア・トリガーガード）
- `src/scene/sculpted.ts` — `ExtrudeGeometry` / `LatheGeometry` による非ブロック彫刻SF部品（肉抜き穴付ハイパーブレード・曲線油圧クランプ爪・多角形リボルバーシュラウド＆ハンマー・回して引き抜くバヨネット式リミッター解除栓・肉抜き穴付ラダーペダル）
- `src/scene/greebles.ts` — 機械装飾プロシージャルビルダー（平歯車・幾何学紋章・多色配線束＆クランプ・油圧配管＆フランジ・冷却ルーバー・ネジ列・工業ステンシル銘板）
- `src/scene/leftDoor.ts` — 左ドア＋内向き2段折れ拡張翼（`-127°/+26°` エルゴノミック角度・大きめ判定・8連ボタン群・3系統エネルギー配分フェーダー）
- `src/scene/rightDoor.ts` — 右ドア＋内向き2段折れ拡張翼（`+127°/-26°` エルゴノミック角度・大きめ判定・高速回転ブラーリング付6連リボルバー・3連武装トグル・ツイン・ターボレーザー）
- `src/scene/cockpitScene.ts` — Three.js 3D 5面立体コックピット（自由パン/チルト＋ピンチ/ボタンズームアウト＋慣性カメラ・放射状キャノピー支柱・ハイパースペースワープ・ツインレーザー弾・2ベイ拡張オーバーヘッド・フットウェル実動ペダル）
- `src/scene/interaction.ts` — マルチタッチ対応レイキャスト＆カメラ操作（2本指ピンチズーム/パン・ホイールズーム・右/中ドラッグ視点移動・11pxタップ/ドラッグ判別・リボルバー弾き回転＆タップ停止）
- `src/main.ts` — 統合エントリポイント・グローバル音声アンロック・HUD同期（`textContent` のみ）・デバッグ入口 `window.__coreDeck`
- `tools/test/verify.py` — Playwright 自動検証（エラー検査・1行HUD＆端タブ廃止・自由視点ドラッグ・開閉両対応スピナー検証・スマホ/PC 13枚撮影）

## ルール
- **デザイン・名称・音声はすべてオリジナル**。実在作品やキャラクターの意匠・音声は一切使用しない
- **スマホ縦画面（390×844）で全ギミックが快適に操作・視認できること**を最優先にする
- **セキュリティ**：外部文字列や状態を `innerHTML` に絶対に入れない（DOM 生成＋`textContent` のみ）。外部通信なし・CSP 明示
- **数値は定数にまとめる**：コア特性・熱力学・しきい値・操作感度は `src/core/constants.ts` に集約する
- **画質切替**：影・高解像度・パーティクル数などを画質「高 / 低」で切り替えられるようにする
- **確認手順**：変更後は必ず `npm run typecheck` と `npm run build` を通し、`tools/test/verify.py` でスマホ／PC のスクリーンショットを撮影し自分で目視確認する
- **報告の型**：「変えたこと → 確かめたこと → 確かめていないこと → 次」

## デバッグの入口
- `window.__coreDeck`：`.engine` / `.state()` / `.step(dt, n)` / `.coldStartSequence()` / `.setQuality('high'|'low')` / `.setMuted(bool)` / `.setHaptics(bool)` / `.setHatchOpen(bool, instant?)` / `.toggleHatch()` / `.pressAuthKey(digit)` / `.startRetinaScan()` / `.insertSigil()` / `.unlockAllAuth(instant?)` / `.resetAuth()` / `.setDeck('up'|'left'|'center'|'right'|'down', instant?)` / `.getDeck()` / `.setCameraView(yaw, pitch, zoom?, instant?)` / `.getCameraView()` / `.zoomCamera(mult)` / `.resetCamera(instant?)` / `.toggle(idx)` / `.flipOverheadToggle(idx)` / `.interactLimiter()` / `.pressPedal('L'|'R')` / `.toggleHyperdrive()` / `.pressAuxButton(idx)` / `.fireCannon()` / `.insertCore(id)` / `.lockCore(bool)` / `.setDialFreq(v)` / `.setPressure(v)` / `.crankSpin(delta)` / `.setSafetyCover(bool)` / `.setIgnition(bool)` / `.setThrottle(l, r)` / `.setShift(gate)` / `.setGear('1'|'2'|'3'|'4'|'5'|'N'|'R')` / `.insertSword()` / `.drawSword()` / `.swordSurge()` / `.setRevolverOpen(bool)` / `.loadRevolver()` / `.ejectRevolver()` / `.spinRevolver(rad, impulseVel?)` / `.brakeRevolver()` / `.fireRevolver()` / `.hitGlass()` / `.pressOverride()` / `.repairGlass()` / `.setVisor(bool)` / `.pullVent()` / `.pullFuse()` / `.replaceFuse()` / `.toggleCable()` / `.shutdown()`
