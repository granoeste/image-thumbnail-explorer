# CLAUDE.md — Image Thumbnail Explorer

## Overview

VS Code拡張機能。Explorer サイドバーで画像・動画のサムネイルをグリッド表示する。
現在のバージョン: **1.2.0** / VS Code `^1.80.0` 必須。

## Project Structure

```
src/
├── extension.ts          # エントリポイント: activate(), コマンド登録, FileWatcher, 設定変更監視
├── folderTreeProvider.ts # サイドバーのフォルダツリー (TreeDataProvider)
├── mediaUtils.ts         # メディアファイル検出・スキャン (isMediaFile, scanDirectory)
├── thumbnailProvider.ts  # サイドバーのサムネイルWebView (WebviewViewProvider)
├── thumbnailPanel.ts     # エディタ領域のサムネイルWebView (WebviewPanel, openInEditor)
├── thumbnailHtml.ts      # サムネイルグリッドの HTML/CSS/JS 生成 (共通ロジック)
├── previewPanel.ts       # カスタムプレビューパネル (ズーム・パン・ナビゲーション)
├── metadataPanel.ts      # メタデータ表示パネル (SD / ComfyUI / EXIF 対応) + HTML 生成 (共通)
├── metadataViewProvider.ts # セカンダリサイドバーのメタデータ表示 (WebviewViewProvider)
├── metadataParser.ts     # SD メタデータ文字列パース (A1111 形式)
├── comfyuiParser.ts      # ComfyUI ノードグラフ JSON パース (プロンプト・設定抽出)
├── pngReader.ts          # PNG バイナリ解析 (tEXt チャンク読み取り, IHDR 画像サイズ)
└── exifReader.ts         # JPEG EXIF バイナリ解析 (IFD0/ExifSubIFD/GPS タグ)
out/                      # コンパイル済みJS + sourcemap
*.vsix                    # パッケージ済みリリース
```

## Build & Development

```bash
npm run compile    # 単発ビルド
npm run watch      # watchモード (開発時推奨)
npx vsce package   # .vsix 生成
```

- **デバッグ**: F5 で Extension Development Host 起動 (`.vscode/launch.json`)
- **依存**: ランタイム依存なし。devDeps は `typescript`, `@types/vscode`, `@types/node` のみ

## Architecture

### Provider パターン
- `ThumbnailProvider` — `WebviewViewProvider` 実装。サイドバーのサムネイルグリッド
- `ThumbnailPanel` — `WebviewPanel` 実装。エディタ領域のサムネイルグリッド（openInEditor）
- `FolderTreeProvider` — `TreeDataProvider<FolderItem>` 実装。メディアを含むフォルダをツリー表示
- `PreviewPanel` — `WebviewPanel` 実装。画像/動画プレビュー（シングルトン）
- `MetadataPanel` — `WebviewPanel` 実装。メタデータ表示（シングルトン、ViewColumn.Two）
- `MetadataViewProvider` — `WebviewViewProvider` 実装。セカンダリサイドバー（右サイド）のメタデータ表示

### サムネイル選択同期
- `PreviewPanel.onDidNavigate()` コールバックで、プレビューのナビゲーション時にサムネイルグリッドの選択を同期
- `ThumbnailProvider.selectFile()` / `ThumbnailPanel.selectFile()` で webview にメッセージ送信
- `.thumb.selected` CSS クラスでハイライト表示 + `scrollIntoView()` で自動スクロール

### イベント駆動
- FileSystemWatcher でファイル変更を検知し自動リフレッシュ
- `onDidChangeConfiguration` でサムネイルサイズ/フィット変更時に再描画
- WebView ↔ Extension 間はメッセージパッシングで通信
- TreeDataProvider は EventEmitter で変更通知

### セキュリティ
- CSP: `default-src 'none'` + nonce ベースの allowlist
- `escapeHtml()` でファイル名の XSS を防止
- `_getResourceRoots()` で WebView のリソースアクセスを制限

## Supported Media Types

- **画像**: PNG, JPG, JPEG, GIF, WebP, BMP, SVG
- **動画**: MP4, WebM

## Configuration

| Setting | Options | Default | Description |
|---------|---------|---------|-------------|
| `imageThumbnails.thumbnailSize` | `small` (80px) / `medium` (120px) / `large` (180px) | `medium` | サムネイルサイズ |
| `imageThumbnails.thumbnailFit` | `crop` / `fitHeight` / `fitWidth` / `fitCenter` | `crop` | サムネイルのフィット方式 |

## Commands

| Command ID | Description | Trigger |
|------------|-------------|---------|
| `imageThumbnails.showFolder` | フォルダのサムネイル表示 | Explorer右クリックメニュー |
| `imageThumbnails.refresh` | サムネイル手動リフレッシュ | ツールバーボタン |
| `imageThumbnails.openInEditor` | エディタ領域でサムネイル表示 | ツールバーボタン |
| `imageThumbnails.treeSelectFolder` | ツリー選択時の内部コマンド | ツリーアイテムクリック |
| `imageThumbnails.openPreview` | サムネイルのプレビュー表示 | サムネイル右クリックメニュー |
| `imageThumbnails.revealInExplorer` | OSファイルエクスプローラーで表示 | サムネイル右クリックメニュー |
| `imageThumbnails.revealDirInExplorer` | ディレクトリをOSで開く | グリッド背景右クリックメニュー |
| `imageThumbnails.cutFile` | ファイル切り取り | サムネイル右クリック / `Ctrl+X` |
| `imageThumbnails.copyFile` | ファイルコピー | サムネイル右クリック / `Ctrl+C` |
| `imageThumbnails.copyPath` | ファイルパスコピー | サムネイル右クリックメニュー |
| `imageThumbnails.pasteFile` | ファイル貼り付け | グリッド背景右クリック / `Ctrl+V` |
| `imageThumbnails.deleteFile` | ファイル削除（ごみ箱） | サムネイル右クリック / `Delete` |
| `imageThumbnails.undo` | 直前の貼り付けを元に戻す | グリッド背景右クリック / `Ctrl+Z` |

## Code Conventions

- **命名**: クラスは PascalCase、メソッドは camelCase、定数は UPPER_CASE
- **Private メンバー**: アンダースコアプレフィックス (`_view`, `_currentDir`)
- **非同期処理**: `fs.promises` + async/await、エラー時は空配列で graceful degradation
- **コメント**: 日本語で記述可
- **型安全**: `tsconfig.json` で `strict: true`
- **リソース管理**: 全 subscription を `context.subscriptions` に push して cleanup

## Preview Panel

サムネイルクリックでエディタ領域にカスタムプレビューパネルを表示する。

| 機能 | 操作 |
|------|------|
| ズームイン/アウト | Ctrl+スクロール（カーソル位置を中心） |
| パン（移動） | マウスドラッグ |
| ファイル切り替え | ◀ ▶ ボタン / ← → キー / ボトムバー上でスクロール |
| フィット表示 | `Fit` ボタン / `0` キー |
| 等倍表示 | `1:1` ボタン / `1` キー |
| ズームボタン | `−` `+` ボタン / `-` `+` キー |
| メタデータ切替 | `Info` ボタン / `i` キー |

- シングルトンパターン（同時に1パネルのみ）
- `position: absolute` + JS の `centerMedia()` でセンタリング
- 動画はコントロール付き自動再生（ミュート）
- Infoボタン active 状態: 控えめなボーダースタイル（テーマリンク色）

## Metadata Panel

プレビュー表示時に自動で隣（ViewColumn.Two）にメタデータパネルを表示する。

### 対応フォーマット
- **SD Metadata** (PNG) — A1111 形式の `parameters` tEXt チャンク
- **ComfyUI** (PNG) — `prompt` / `workflow` tEXt チャンク（ノードグラフ JSON）
- **EXIF** (JPEG) — IFD0 / ExifSubIFD / GPS タグ

### 表示内容
- **SD**: Positive/Negative Prompt（コピーボタン付き）、Generation Settings（行コピー付き）、Raw Metadata
- **ComfyUI**: Export ボタン（Workflow / API Prompt を JSON 保存）、Positive/Negative Prompt（コピーボタン付き）、Generation Settings（行コピー付き）、Workflow Nodes（全ノードを依存順に表示）、Raw Prompt JSON、Raw Workflow JSON
- **EXIF**: Camera / Shooting / Image / GPS / Other カテゴリ別テーブル（行コピー付き）

### 動作仕様
- PNG: tEXt チャンクから `parameters` → SD、`prompt` → ComfyUI の順で判定
- JPEG: EXIF APP1 セグメントを解析
- クリップボードコピーは `vscode.postMessage` → Extension 側で `vscode.env.clipboard` を使用
- `preserveFocus: true` でプレビューパネルのフォーカスを奪わない
- ファイル先頭 64KB を読み取り、IDAT に到達しなければ最大 8MB まで再読み取り
- HTML 生成 (`MetadataPanel.buildHtml`) とメッセージ処理 (`MetadataPanel.handleMessage`) はエディタパネル / サイドバーで共通

### セカンダリサイドバー表示 (`MetadataViewProvider`)
- `viewsContainers.secondarySidebar` に `imageThumbnailsMetadata` コンテナ、`imageThumbnails.metadataView` ビューを登録
- プレビューのナビゲーション (`onDidNavigate`、サムネイルクリック時も含む)、アクティブタブの画像に追従
- 非表示中はファイルパスだけ記録し、表示されたときに再描画（無駄な読み取りを避ける）
- サイドバー表示中はプレビューの Info をオフ（エディタ側パネルを閉じる）、非表示になると元の状態に戻す（`PreviewPanel.setMetadataSidebarVisible`）
- サイドバー表示中でも Info ボタン / `i` キーで手動オンは可能（手動操作後は自動復元しない）

## Thumbnail Context Menu & File Operations

- `data-vscode-context` 属性でネイティブ webview コンテキストメニューを実装
- サムネイル要素に `webviewSection: 'thumbnail'` + `filePath`、グリッド背景に `webviewSection: 'grid'` を設定
- `package.json` の `menus > webview/context` で `when` 句による出し分け
- `keybindings` セクションで `focusedView == 'imageThumbnails.panel'` スコープのショートカットを登録（メニューにキー表示）
- Webview 内の JS でも `keydown` をハンドリングし、postMessage → Extension 側コマンド実行
- Delete は `useTrash: true` でごみ箱に移動
- Undo スタック（`UndoEntry[]`）で paste 操作の巻き戻しを管理（copy → ごみ箱削除、move → 移動戻し）
- 内部クリップボード（`clipboardFile`）で cut/copy 状態を管理

## Folder Tree

- `getChildren(undefined)` でワークスペースルートアイテム（`root-folder` アイコン、`None` 状態）をトップに表示
- サブフォルダは `_getSubfolders()` に分離

## Key Implementation Notes

- サムネイルは `webview.asWebviewUri()` で安全にファイルパスを変換して表示
- 画像は `loading="lazy"` でパフォーマンス最適化
- 動画は `preload="metadata"` で帯域を節約、"VIDEO" バッジをオーバーレイ表示
- VS Code テーマ変数 (`var(--vscode-*)`) でテーマ統合
- ドットファイル (`.` prefix) はツリー表示から除外

## When Making Changes

- `mediaUtils.ts` の `IMAGE_EXTENSIONS` / `VIDEO_EXTENSIONS` で対応形式を追加可能
- 新しいフィットモードは `thumbnailHtml.ts` の CSS 分岐に追加
- サイズ追加は `thumbnailHtml.ts` の `SIZE_MAP` と `package.json` の enum 両方を更新
- WebView の HTML 変更時は CSP ヘッダーとの整合性を確認すること
- メタデータ関連コード（`pngReader.ts`, `metadataParser.ts`, `comfyuiParser.ts`, `exifReader.ts`）は `image-metadata-viewer` と共有。変更時は両プロジェクトを同期すること
