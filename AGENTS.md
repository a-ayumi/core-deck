# CORE-DECK — AI へのルール

> スマホ縦画面（390×844）でガチャガチャ触って楽しむ、完全オリジナルデザインの **3D メカコックピット＆パーツ整備トイ／シミュレーター**。

## コマンド
- `npm run dev` — 開発サーバー
- `npm run typecheck` — 型チェックのみ
- `npm run build` — 型チェック + 本番ビルド（作業の区切りごとに必ず通す）
- `npm run preview` — 本番ビルドプレビュー

## 構成（どこに何があるか）
- `docs/PLAN.md` — 合意済み要件 v1・Phase 1〜4 ロードマップ・検証計測数値
- `index.html` — スマホ縦画面最優先（390×844）／PC ワイド対応の1行スリムヘッダ（`−/+/▲/▼/⌖/SFX/VIB/≡`）＆格納式メニュー（`U/L/C/R/D/B`）シェル
- `src/style.css` — 工業計器調レスポンシブオーバーレイ（1行 `31px` `#top-bar`・格納式 `#hud-drawer`・マルチタッチ対応）
- `src/core/types.ts` — 状態（`DeckView` `'back'` / `rear` / `hapticsEnabled` / `overheadPlugs` / `patchBay` / `yoke` 含む）・イベント・コア定義型
- `src/core/constants.ts` — コア3種・360°自由カメラ（閉扉時制限 `CAM_YAW_CLOSED_LIMIT`）/上下昇降制限・ハンドスピナー摩擦＆最高回転数・重厚アクチュエータ速度の定数集
- `src/core/engine.ts` — DOM 非依存コックピット状態機械（起動・過熱・故障・復旧・開閉両対応スピナー・6ソケットパッチ盤・電源プラグ・中央操縦桿＆両親指ビーム・背面シールド遮断機＆冷却バルブ）
- `src/audio/soundEngine.ts` — `lowshelf` 低音ブースト（`140Hz/+6dB`）＋マスターコンプレッサー・`heavyThud` 重厚金属音・背面遮断機/バルブ音・iOS/Android初回アンロック保証・Android振動＆iOS Taptic Engine・連続ベアリング回転音
- `src/scene/textures.ts` — プロシージャル PBR 風 Canvas テクスチャ（金属・警告縞・銘板・ガラス亀裂・装甲ハッチ・目盛）＋360°宇宙星雲ドーム・円形スタースプライト・放射グロースプライト・クレーター付月・巨大リング惑星＆環テクスチャ＋ライブ CRT/ワイド HUD/バイザー/パスコード LCD/角膜スキャナー描画
- `src/scene/parts.ts` — 高精細 3D ハードウェア部品キット（ジュエル LED・墨入れエッジ線・航空機ガード付トグル・ミサイルカバー IGN・マッシュルームボタン・コア・トリガーガード）
- `src/scene/sculpted.ts` — `ExtrudeGeometry` / `LatheGeometry` による非ブロック彫刻SF部品（ハイパーブレード・曲線クランプ爪・多角形リボルバーシュラウド・リミッター解除栓・ラダーペダル・パッチジャック＆プラグ・露出真鍮端子付電源プラグ・中央操縦桿＆両親指赤ビームボタン）
- `src/scene/greebles.ts` — 機械装飾プロシージャルビルダー（平歯車・幾何学紋章・多色配線束＆クランプ・油圧配管＆フランジ・冷却ルーバー・ネジ列・工業ステンシル銘板）
- `src/scene/leftDoor.ts` — 左ドア＋内向き2段折れ拡張翼（6ソケット **`PATCH MATRIX // 400V`** ＆ 3本動的 `TubeGeometry` 垂れケーブル・3系統エネルギー配分フェーダー・重厚トグル減衰）
- `src/scene/rightDoor.ts` — 右ドア＋内向き2段折れ拡張翼（高速回転ブラーリング付6連リボルバー・3連武装トグル・ツイン・ターボレーザー・重厚トグル減衰）
- `src/scene/cockpitScene.ts` — Three.js 3D 360°パノラマコックピット（連続360°見回し＋最短円弧補間・キャビン内ピボット遷移・900星 `THREE.Points`＋巨大リング惑星＋軌道リングステーション＋クレーター月＋小惑星帯＋360°ワープ星流・背面パノラマ窓＆ワープ炉＆冷却バルブ＆後方シールド遮断機・スマート背面カリング・重厚マイクロリコイル）
- `src/scene/interaction.ts` — マルチタッチ対応レイキャスト（非表示親グループ除外ガード付）＆カメラ操作（2本指ピンチズーム/上下昇降/水平パン・Shift+ドラッグ昇降・両親指ビーム＆複式スロットル独立マルチタッチ・パッチジャックタップ/ドラッグ繋ぎ替え・リボルバー弾き回転・背面バルブ回転＆遮断機タップ）
- `src/main.ts` — 統合エントリポイント・グローバル音声アンロック・HUD同期（`textContent` のみ）・デバッグ入口 `window.__coreDeck`
- `tools/test/verify.py` — Playwright 自動検証（エラー検査・1行HUD `31px`・360°左右/背面180°・背面遮断機＆バルブ・パッチ盤入替・電源プラグ引抜・操縦桿＆赤ビーム・スピナー検証・スマホ/PC 17枚撮影）

## ルール
- **デザイン・名称・音声はすべてオリジナル**。実在作品やキャラクターの意匠・音声は一切使用しない
- **スマホ縦画面（390×844）で全ギミックが快適に操作・視認できること**を最優先にする
- **セキュリティ**：外部文字列や状態を `innerHTML` に絶対に入れない（DOM 生成＋`textContent` のみ）。外部通信なし・CSP 明示
- **数値は定数にまとめる**：コア特性・熱力学・しきい値・操作感度は `src/core/constants.ts` に集約する
- **画質切替**：影・高解像度・パーティクル数などを画質「高 / 低」で切り替えられるようにする
- **確認手順**：変更後は必ず `npm run typecheck` と `npm run build` を通し、`tools/test/verify.py` でスマホ／PC のスクリーンショットを撮影し自分で目視確認する
- **報告の型**：「変えたこと → 確かめたこと → 確かめていないこと → 次」

## デバッグの入口
- `window.__coreDeck`：`.engine` / `.state()` / `.step(dt, n)` / `.coldStartSequence()` / `.setQuality('high'|'low')` / `.setMuted(bool)` / `.setHaptics(bool)` / `.setHatchOpen(bool, instant?)` / `.toggleHatch()` / `.pressAuthKey(digit)` / `.startRetinaScan()` / `.insertSigil()` / `.unlockAllAuth(instant?)` / `.resetAuth()` / `.setDeck('up'|'left'|'center'|'right'|'down'|'back', instant?)` / `.getDeck()` / `.setCameraView(yaw, pitch, zoom?, instant?, elev?)` / `.getCameraView()` / `.elevateCamera(dElev)` / `.zoomCamera(mult)` / `.resetCamera(instant?)` / `.toggle(idx)` / `.flipOverheadToggle(idx)` / `.toggleOverheadPlug(idx)` / `.interactPatchJack(jackIdx)` / `.connectPatchJacks(from, to)` / `.setYoke(pitch, roll)` / `.fireYoke('L'|'R')` / `.toggleRearShield()` / `.turnRearValve(delta?)` / `.interactLimiter()` / `.pressPedal('L'|'R')` / `.toggleHyperdrive()` / `.fireCannon()` / `.insertCore(id)` / `.lockCore(bool)` / `.setDialFreq(v)` / `.setPressure(v)` / `.crankSpin(delta)` / `.setSafetyCover(bool)` / `.setIgnition(bool)` / `.setThrottle(l, r)` / `.setShift(gate)` / `.setGear('1'|'2'|'3'|'4'|'5'|'N'|'R')` / `.insertSword()` / `.drawSword()` / `.swordSurge()` / `.setRevolverOpen(bool)` / `.loadRevolver()` / `.ejectRevolver()` / `.spinRevolver(rad, impulseVel?)` / `.brakeRevolver()` / `.fireRevolver()` / `.hitGlass()` / `.pressOverride()` / `.repairGlass()` / `.setVisor(bool)` / `.pullVent()` / `.pullFuse()` / `.replaceFuse()` / `.toggleCable()` / `.shutdown()`
