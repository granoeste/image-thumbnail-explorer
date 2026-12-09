import * as vscode from "vscode";
import * as path from "path";
import { readPngMetadata, readPngSize } from "./pngReader";
import { parseSDParameters, SDMetadata } from "./metadataParser";
import { parseComfyUIPrompt, ComfyUIMetadata, ComfyUINodeInfo } from "./comfyuiParser";
import { readExifData, ExifData } from "./exifReader";
import { readMp4Metadata, extractComfyUIFromMp4Tags, Mp4Metadata, Mp4VideoInfo } from "./mp4Reader";
import { readJsonMetadata } from "./jsonMetadataReader";

function getNonce(): string {
  let text = "";
  const possible =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  for (let i = 0; i < 32; i++) {
    text += possible.charAt(Math.floor(Math.random() * possible.length));
  }
  return text;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export type MetadataInfo =
  /** badge: 生成ツール名（JSON エクスポートの tool。省略時は "SD Metadata"） */
  | { kind: "sd"; data: SDMetadata; badge?: string }
  /** note: 表示上の注記（UI 形式 workflow から変換した場合など） */
  | { kind: "comfyui"; data: ComfyUIMetadata; video?: Mp4VideoInfo; note?: string }
  | { kind: "exif"; data: ExifData }
  | { kind: "video"; data: Mp4Metadata }
  | { kind: "none" };

const JPEG_EXTENSIONS = new Set([".jpg", ".jpeg"]);
/** メタデータ (comment タグ等) を読む動画形式 */
const MP4_EXTENSIONS = new Set([".mp4"]);
const WORKFLOW_CONVERTED_NOTE =
  "UI 形式の workflow から解析しました（API 形式への変換は推定のため、API Prompt の表示・エクスポートはありません）。";

type ExportKind = "workflow" | "api";

/** JSON 文字列を整形する（パース不可ならそのまま返す） */
function prettyJson(raw: string): string {
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

/**
 * ComfyUI の workflow (UI 形式) または prompt (API 形式) を JSON ファイルとして保存する。
 */
async function exportComfyUIJson(
  imagePath: string,
  kind: ExportKind,
  metadata: ComfyUIMetadata,
): Promise<void> {
  const content = kind === "workflow" ? metadata.rawWorkflow : metadata.rawPrompt;
  if (!content) {
    vscode.window.showWarningMessage(
      kind === "workflow"
        ? "This file does not contain a ComfyUI workflow."
        : "This file does not contain a ComfyUI API prompt.",
    );
    return;
  }

  const baseName = path.basename(imagePath, path.extname(imagePath));
  const suffix = kind === "workflow" ? ".workflow.json" : ".api.json";
  const target = await vscode.window.showSaveDialog({
    defaultUri: vscode.Uri.file(path.join(path.dirname(imagePath), baseName + suffix)),
    filters: { JSON: ["json"] },
    saveLabel: kind === "workflow" ? "Export Workflow" : "Export API Prompt",
    title: kind === "workflow" ? "Export ComfyUI Workflow" : "Export ComfyUI API Prompt",
  });
  if (!target) {
    return;
  }

  try {
    await vscode.workspace.fs.writeFile(target, Buffer.from(prettyJson(content) + "\n", "utf-8"));
    const action = await vscode.window.showInformationMessage(
      `Exported: ${path.basename(target.fsPath)}`,
      "Open",
    );
    if (action === "Open") {
      await vscode.window.showTextDocument(target);
    }
  } catch (err: any) {
    vscode.window.showErrorMessage(`Failed to export: ${err.message}`);
  }
}

/** キー・値テーブルの行（行コピーボタン付き） */
function renderRows(entries: [string, string][]): string {
  return entries
    .map(
      ([key, value]) =>
        `<tr><td class="key">${escapeHtml(key)}</td><td class="value">${escapeHtml(value)}</td><td class="copy-cell"><button class="copy-row-btn" data-copy="${escapeHtml(value)}" title="Copy ${escapeHtml(key)}">Copy</button></td></tr>`,
    )
    .join("\n");
}

/** MP4 の映像情報テーブル */
function renderVideoSection(video: Mp4VideoInfo): string {
  const entries: [string, string | undefined][] = [
    ["Resolution", video.width && video.height ? `${video.width} × ${video.height}` : undefined],
    ["Duration", video.durationSec !== undefined ? `${video.durationSec} s` : undefined],
    ["Frame Rate", video.fps !== undefined ? `${video.fps} fps` : undefined],
    ["Frames", video.frameCount !== undefined ? String(video.frameCount) : undefined],
    ["Codec", video.codec],
  ];
  const rows = renderRows(entries.filter((e): e is [string, string] => e[1] !== undefined));
  return rows ? `<h2>Video</h2><table>${rows}</table>` : "";
}

/**
 * ComfyUI ノードグラフ解析結果を HTML 化。
 */
function renderComfyUINodes(nodes: ComfyUINodeInfo[]): string {
  if (nodes.length === 0) {
    return "";
  }
  const linkCount = nodes.reduce((n, node) => n + node.links.length, 0);

  const items = nodes
    .map((node) => {
      const params = node.params
        .map(
          ([k, v]) =>
            `<tr><td class="key">${escapeHtml(k)}</td><td class="value">${escapeHtml(v)}</td><td class="copy-cell"><button class="copy-row-btn" data-copy="${escapeHtml(v)}" title="Copy ${escapeHtml(k)}">Copy</button></td></tr>`,
        )
        .join("");
      const links = node.links
        .map(
          (l) =>
            `<tr><td class="key">${escapeHtml(l.input)}</td><td class="value link" colspan="2">← <a href="#node-${escapeHtml(l.fromId)}">#${escapeHtml(l.fromId)} ${escapeHtml(l.fromClassType)}</a> <span class="slot">[${l.fromSlot}]</span></td></tr>`,
        )
        .join("");
      const title = node.title
        ? ` <span class="node-title">${escapeHtml(node.title)}</span>`
        : "";
      return `<div class="node" id="node-${escapeHtml(node.id)}">
      <div class="node-header"><span class="node-id">#${escapeHtml(node.id)}</span> <span class="node-class">${escapeHtml(node.classType)}</span>${title}</div>
      ${params || links ? `<table>${params}${links}</table>` : ""}
    </div>`;
    })
    .join("\n");

  return `<details class="nodes"${nodes.length <= 40 ? " open" : ""}>
    <summary>Workflow Nodes (${nodes.length} nodes, ${linkCount} links)</summary>
    <div class="nodes-list">${items}</div>
  </details>`;
}

export class MetadataPanel {
  private static _instance: MetadataPanel | undefined;
  private readonly _panel: vscode.WebviewPanel;
  private _disposables: vscode.Disposable[] = [];
  /** 表示中の ComfyUI メタデータ（エクスポート用） */
  private _currentComfyUI: { filePath: string; data: ComfyUIMetadata } | undefined;

  public static hide(): void {
    if (MetadataPanel._instance) {
      MetadataPanel._instance._panel.dispose();
    }
  }

  public static async show(filePath: string): Promise<void> {
    const ext = path.extname(filePath).toLowerCase();
    const info = await MetadataPanel._readMetadata(filePath, ext);

    if (!MetadataPanel._instance) {
      const panel = vscode.window.createWebviewPanel(
        "imageThumbnails.metadata",
        "Metadata",
        { viewColumn: vscode.ViewColumn.Two, preserveFocus: true },
        { enableScripts: true },
      );
      MetadataPanel._instance = new MetadataPanel(panel);
    }

    MetadataPanel._instance._panel.reveal(vscode.ViewColumn.Two, true);
    MetadataPanel._instance._render(filePath, info);
  }

  /**
   * ファイルからメタデータを読み取る（PNG: SD / ComfyUI、JPEG: EXIF、MP4: ComfyUI / 映像情報）。
   */
  public static async readMetadata(filePath: string): Promise<MetadataInfo> {
    return MetadataPanel._readMetadata(filePath, path.extname(filePath).toLowerCase());
  }

  /**
   * メタデータ表示用の HTML とタイトルを生成する（エディタパネル / サイドバー共通）。
   */
  public static buildHtml(filePath: string, info: MetadataInfo): { title: string; html: string } {
    const fileName = path.basename(filePath);
    switch (info.kind) {
      case "sd":
        return { title: `${info.badge ?? "SD"}: ${fileName}`, html: MetadataPanel._sdHtml(fileName, info.data, info.badge) };
      case "comfyui":
        return {
          title: `ComfyUI: ${fileName}`,
          html: MetadataPanel._comfyuiHtml(fileName, info.data, info.video, info.note),
        };
      case "exif":
        return { title: `EXIF: ${fileName}`, html: MetadataPanel._exifHtml(fileName, info.data) };
      case "video":
        return { title: `Video: ${fileName}`, html: MetadataPanel._videoHtml(fileName, info.data) };
      case "none":
        return { title: `Info: ${fileName}`, html: MetadataPanel._emptyHtml() };
    }
  }

  /**
   * Webview からのメッセージ処理（コピー / エクスポート）。エディタパネル / サイドバー共通。
   */
  public static handleMessage(
    msg: any,
    comfyui: { filePath: string; data: ComfyUIMetadata } | undefined,
  ): void {
    if (msg.type === "info") {
      vscode.window.showInformationMessage(msg.text);
    } else if (msg.type === "copy") {
      vscode.env.clipboard.writeText(msg.text).then(() => {
        vscode.window.showInformationMessage("Copied to clipboard!");
      });
    } else if (msg.type === "export") {
      if (comfyui && (msg.kind === "workflow" || msg.kind === "api")) {
        exportComfyUIJson(comfyui.filePath, msg.kind, comfyui.data);
      }
    }
  }

  private static async _readMetadata(
    filePath: string,
    ext: string,
  ): Promise<MetadataInfo> {
    // PNG → SD or ComfyUI metadata
    if (ext === ".png") {
      try {
        const chunks = await readPngMetadata(filePath);
        const raw = chunks.get("parameters");
        if (raw) {
          return { kind: "sd", data: parseSDParameters(raw) };
        }
        const prompt = chunks.get("prompt") || "";
        const workflow = chunks.get("workflow") || "";
        if (prompt || workflow) {
          const imageSize = await readPngSize(filePath).catch(() => undefined);
          return {
            kind: "comfyui",
            data: parseComfyUIPrompt(prompt, workflow, imageSize),
          };
        }
      } catch {
        /* fall through */
      }
    }

    // MP4 → ComfyUI metadata (comment タグ) or 映像情報のみ
    if (MP4_EXTENSIONS.has(ext)) {
      try {
        const mp4 = await readMp4Metadata(filePath);
        const { rawPrompt, rawWorkflow } = extractComfyUIFromMp4Tags(mp4.tags);
        if (rawPrompt || rawWorkflow) {
          const { width, height } = mp4.video ?? {};
          const videoSize = width && height ? { width, height } : undefined;
          return {
            kind: "comfyui",
            data: parseComfyUIPrompt(rawPrompt, rawWorkflow, videoSize),
            video: mp4.video,
          };
        }
        if (mp4.video || mp4.tags.size > 0) {
          return { kind: "video", data: mp4 };
        }
      } catch {
        /* 書き込み途中・破損ファイルは none 扱い */
      }
    }

    // JSON → ComfyUI (API / UI 形式) or 画像から書き出したエクスポート形式
    if (ext === ".json") {
      return MetadataPanel._readJsonMetadata(filePath);
    }

    // JPEG → EXIF
    if (JPEG_EXTENSIONS.has(ext)) {
      try {
        const exif = await readExifData(filePath);
        if (exif && Object.keys(exif).length > 0) {
          return { kind: "exif", data: exif };
        }
      } catch {
        /* fall through */
      }
    }

    return { kind: "none" };
  }

  private static async _readJsonMetadata(filePath: string): Promise<MetadataInfo> {
    const json = await readJsonMetadata(filePath);
    if (json.kind === "export") {
      const { tool, positivePrompt, negativePrompt, settings, raw } = json;
      return { kind: "sd", data: { positivePrompt, negativePrompt, settings, raw }, badge: tool || "JSON" };
    }
    if (json.kind === "comfyui") {
      const parsed = parseComfyUIPrompt(json.rawPrompt, json.rawWorkflow);
      // UI 形式から変換した prompt は推定なので、API Prompt としては表示・エクスポートしない
      return json.format === "workflow"
        ? { kind: "comfyui", data: { ...parsed, rawPrompt: "" }, note: WORKFLOW_CONVERTED_NOTE }
        : { kind: "comfyui", data: parsed };
    }
    return { kind: "none" };
  }

  private constructor(panel: vscode.WebviewPanel) {
    this._panel = panel;

    this._panel.onDidDispose(() => this._dispose(), null, this._disposables);

    this._panel.webview.onDidReceiveMessage(
      (msg) => MetadataPanel.handleMessage(msg, this._currentComfyUI),
      null,
      this._disposables,
    );
  }

  private _render(filePath: string, info: MetadataInfo): void {
    this._currentComfyUI =
      info.kind === "comfyui" ? { filePath, data: info.data } : undefined;
    const { title, html } = MetadataPanel.buildHtml(filePath, info);
    this._panel.title = title;
    this._panel.webview.html = html;
  }

  // ── SD Metadata HTML ──

  /** @param badge バッジに出す生成ツール名（省略時は "SD Metadata"） */
  private static _sdHtml(fileName: string, metadata: SDMetadata, badge = "SD Metadata"): string {
    const nonce = getNonce();
    const settingsRows = Object.entries(metadata.settings)
      .map(
        ([key, value]) =>
          `<tr><td class="key">${escapeHtml(key)}</td><td class="value">${escapeHtml(value)}</td><td class="copy-cell"><button class="copy-row-btn" data-copy="${escapeHtml(value)}" title="Copy ${escapeHtml(key)}">Copy</button></td></tr>`,
      )
      .join("\n");

    return /* html */ `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy"
  content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
${MetadataPanel._commonStyles()}
</head>
<body>
  <div class="file-name">${escapeHtml(fileName)}</div>
  <span class="badge ${/comfyui/i.test(badge) ? "comfyui" : "sd"}">${escapeHtml(badge)}</span>

  <div class="section-header">
    <h2>Positive Prompt</h2>
    <button class="copy-btn" data-copy-id="positive">Copy</button>
  </div>
  <div class="prompt-block" id="positive">${escapeHtml(metadata.positivePrompt)}</div>

  ${
    metadata.negativePrompt
      ? `
  <div class="negative">
    <div class="section-header">
      <h2>Negative Prompt</h2>
      <button class="copy-btn" data-copy-id="negative">Copy</button>
    </div>
    <div class="prompt-block" id="negative">${escapeHtml(metadata.negativePrompt)}</div>
  </div>
  `
      : ""
  }

  ${
    settingsRows
      ? `
  <h2>Generation Settings</h2>
  <table>${settingsRows}</table>
  `
      : ""
  }

  <details>
    <summary>Raw Metadata</summary>
    <button class="copy-btn" data-copy-id="raw" style="margin-top:4px">Copy Raw</button>
    <div class="prompt-block" id="raw">${escapeHtml(metadata.raw)}</div>
  </details>

  ${MetadataPanel._copyScript(nonce)}
</body>
</html>`;
  }

  // ── ComfyUI HTML ──

  /**
   * @param video MP4 の場合の映像情報（Video セクションを表示）
   * @param note 表示上の注記（UI 形式 workflow から変換した場合など）
   */
  private static _comfyuiHtml(
    fileName: string,
    metadata: ComfyUIMetadata,
    video?: Mp4VideoInfo,
    note?: string,
  ): string {
    const nonce = getNonce();
    const settingsRows = renderRows(Object.entries(metadata.settings));

    let formattedPrompt = metadata.rawPrompt;
    try {
      formattedPrompt = JSON.stringify(JSON.parse(metadata.rawPrompt), null, 2);
    } catch {}

    return /* html */ `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy"
  content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
${MetadataPanel._commonStyles()}
</head>
<body>
  <div class="file-name">${escapeHtml(fileName)}</div>
  <span class="badge comfyui">ComfyUI</span>

  <div class="export-bar">
    ${
      metadata.rawWorkflow
        ? `<button class="export-btn" data-export="workflow" title="ComfyUI にドラッグ＆ドロップで読み込める UI 形式の workflow JSON を保存">Export Workflow (.json)</button>`
        : ""
    }
    ${
      metadata.rawPrompt
        ? `<button class="export-btn${metadata.rawWorkflow ? " secondary" : ""}" data-export="api" title="ComfyUI API 形式 (prompt) の JSON を保存。ComfyUI に読み込み、または /prompt API で実行可能">Export API Prompt (.json)</button>`
        : ""
    }
  </div>
  ${
    metadata.rawWorkflow
      ? ""
      : `<div class="note">このファイルには UI 形式の workflow が含まれていません。API 形式の prompt をエクスポートできます（ComfyUI にドラッグ＆ドロップで読み込み可能）。</div>`
  }

  ${note ? `<div class="note">${escapeHtml(note)}</div>` : ""}

  ${video ? renderVideoSection(video) : ""}

  <div class="section-header">
    <h2>Positive Prompt</h2>
    <button class="copy-btn" data-copy-id="positive">Copy</button>
  </div>
  <div class="prompt-block" id="positive">${escapeHtml(metadata.positivePrompt || "(none)")}</div>

  ${
    metadata.negativePrompt
      ? `
  <div class="negative">
    <div class="section-header">
      <h2>Negative Prompt</h2>
      <button class="copy-btn" data-copy-id="negative">Copy</button>
    </div>
    <div class="prompt-block" id="negative">${escapeHtml(metadata.negativePrompt)}</div>
  </div>
  `
      : ""
  }

  ${
    settingsRows
      ? `
  <h2>Generation Settings</h2>
  <table>${settingsRows}</table>
  `
      : ""
  }

  ${renderComfyUINodes(metadata.nodes)}

  ${
    metadata.rawPrompt
      ? `
  <details>
    <summary>Raw Prompt (JSON)</summary>
    <button class="copy-btn" data-copy-id="raw-prompt" style="margin-top:4px">Copy</button>
    <div class="prompt-block raw-json" id="raw-prompt">${escapeHtml(formattedPrompt)}</div>
  </details>
  `
      : ""
  }

  ${
    metadata.rawWorkflow
      ? `
  <details>
    <summary>Raw Workflow (JSON)</summary>
    <button class="copy-btn" data-copy-id="raw-workflow" style="margin-top:4px">Copy</button>
    <div class="prompt-block raw-json" id="raw-workflow">${escapeHtml(metadata.rawWorkflow)}</div>
  </details>
  `
      : ""
  }

  ${MetadataPanel._copyScript(nonce)}
</body>
</html>`;
  }

  // ── EXIF HTML ──

  private static _exifHtml(fileName: string, exif: ExifData): string {
    // Group EXIF tags into categories
    const camera: [string, string][] = [];
    const shooting: [string, string][] = [];
    const image: [string, string][] = [];
    const gps: [string, string][] = [];
    const other: [string, string][] = [];

    const cameraKeys = new Set([
      "Make",
      "Model",
      "BodySerialNumber",
      "LensMake",
      "LensModel",
      "LensInfo",
      "Software",
    ]);
    const shootingKeys = new Set([
      "ExposureTime",
      "FNumber",
      "ISO",
      "FocalLength",
      "FocalLengthIn35mmFilm",
      "ExposureBiasValue",
      "MeteringMode",
      "Flash",
      "SceneCaptureType",
      "ShutterSpeedValue",
      "ApertureValue",
    ]);
    const imageKeys = new Set([
      "PixelXDimension",
      "PixelYDimension",
      "Orientation",
      "ColorSpace",
      "XResolution",
      "YResolution",
      "DateTime",
      "DateTimeOriginal",
      "DateTimeDigitized",
      "ImageDescription",
      "Artist",
      "Copyright",
    ]);
    const gpsKeys = new Set(["GPS", "GPSAltitude"]);

    for (const [key, value] of Object.entries(exif)) {
      const entry: [string, string] = [key, value];
      if (cameraKeys.has(key)) {
        camera.push(entry);
      } else if (shootingKeys.has(key)) {
        shooting.push(entry);
      } else if (imageKeys.has(key)) {
        image.push(entry);
      } else if (gpsKeys.has(key)) {
        gps.push(entry);
      } else {
        other.push(entry);
      }
    }

    const makeTable = (rows: [string, string][]) =>
      rows
        .map(
          ([k, v]) =>
            `<tr><td class="key">${escapeHtml(MetadataPanel._formatExifLabel(k))}</td><td class="value">${escapeHtml(v)}</td><td class="copy-cell"><button class="copy-row-btn" data-copy="${escapeHtml(v)}" title="Copy ${escapeHtml(MetadataPanel._formatExifLabel(k))}">Copy</button></td></tr>`,
        )
        .join("\n");

    const sections: string[] = [];
    if (camera.length) {
      sections.push(`<h2>Camera</h2><table>${makeTable(camera)}</table>`);
    }
    if (shooting.length) {
      sections.push(`<h2>Shooting</h2><table>${makeTable(shooting)}</table>`);
    }
    if (image.length) {
      sections.push(`<h2>Image</h2><table>${makeTable(image)}</table>`);
    }
    if (gps.length) {
      sections.push(`<h2>GPS</h2><table>${makeTable(gps)}</table>`);
    }
    if (other.length) {
      sections.push(`<h2>Other</h2><table>${makeTable(other)}</table>`);
    }

    const nonce = getNonce();
    return /* html */ `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy"
  content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
${MetadataPanel._commonStyles()}
</head>
<body>
  <div class="file-name">${escapeHtml(fileName)}</div>
  <span class="badge exif">EXIF</span>
  ${sections.join("\n")}
  ${MetadataPanel._copyScript(nonce)}
</body>
</html>`;
  }

  // ── Video (MP4, ComfyUI メタデータなし) HTML ──

  private static _videoHtml(fileName: string, metadata: Mp4Metadata): string {
    const nonce = getNonce();
    const tagRows = renderRows([...metadata.tags.entries()]);
    return /* html */ `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy"
  content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
${MetadataPanel._commonStyles()}
</head>
<body>
  <div class="file-name">${escapeHtml(fileName)}</div>
  <span class="badge video">Video</span>
  ${metadata.video ? renderVideoSection(metadata.video) : ""}
  ${tagRows ? `<h2>Metadata Tags</h2><table>${tagRows}</table>` : ""}
  ${MetadataPanel._copyScript(nonce)}
</body>
</html>`;
  }

  private static _formatExifLabel(key: string): string {
    const labels: Record<string, string> = {
      Make: "Make",
      Model: "Model",
      LensMake: "Lens Make",
      LensModel: "Lens Model",
      LensInfo: "Lens Info",
      BodySerialNumber: "Serial Number",
      Software: "Software",
      ExposureTime: "Exposure",
      FNumber: "Aperture",
      ISO: "ISO",
      FocalLength: "Focal Length",
      FocalLengthIn35mmFilm: "Focal Length (35mm)",
      ExposureBiasValue: "Exposure Bias",
      MeteringMode: "Metering",
      Flash: "Flash",
      SceneCaptureType: "Scene Type",
      ShutterSpeedValue: "Shutter Speed",
      ApertureValue: "Aperture Value",
      PixelXDimension: "Width",
      PixelYDimension: "Height",
      Orientation: "Orientation",
      ColorSpace: "Color Space",
      XResolution: "X Resolution",
      YResolution: "Y Resolution",
      DateTime: "Date/Time",
      DateTimeOriginal: "Date Taken",
      DateTimeDigitized: "Date Digitized",
      ImageDescription: "Description",
      Artist: "Artist",
      Copyright: "Copyright",
      GPS: "Coordinates",
      GPSAltitude: "Altitude",
      ExifVersion: "EXIF Version",
    };
    return labels[key] || key;
  }

  // ── Empty / No metadata ──

  /** メッセージのみのプレースホルダー HTML */
  public static placeholderHtml(message: string): string {
    return MetadataPanel._emptyHtml(message);
  }

  private static _emptyHtml(message: string = "No metadata found"): string {
    return /* html */ `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<style>
  body {
    font-family: var(--vscode-font-family);
    color: var(--vscode-foreground);
    background: var(--vscode-editor-background);
    display: flex;
    align-items: center;
    justify-content: center;
    height: 100vh;
    margin: 0;
    opacity: 0.5;
  }
</style>
</head>
<body>
  <p>${escapeHtml(message)}</p>
</body>
</html>`;
  }

  // ── Shared script ──

  private static _copyScript(nonce: string): string {
    return `<script nonce="${nonce}">
    const vscode = acquireVsCodeApi();
    // Copy by element id (for prompt blocks)
    document.querySelectorAll('[data-copy-id]').forEach(btn => {
      btn.addEventListener('click', () => {
        const el = document.getElementById(btn.dataset.copyId);
        if (el) {
          vscode.postMessage({ type: 'copy', text: el.textContent || '' });
        }
      });
    });
    // Copy by data attribute (for table rows)
    document.querySelectorAll('[data-copy]').forEach(btn => {
      btn.addEventListener('click', () => {
        vscode.postMessage({ type: 'copy', text: btn.dataset.copy });
      });
    });
    // Export (ComfyUI workflow / API prompt)
    document.querySelectorAll('[data-export]').forEach(btn => {
      btn.addEventListener('click', () => {
        vscode.postMessage({ type: 'export', kind: btn.dataset.export });
      });
    });
  </script>`;
  }

  // ── Shared styles ──

  private static _commonStyles(): string {
    return `<style>
  body {
    font-family: var(--vscode-font-family);
    font-size: var(--vscode-font-size);
    color: var(--vscode-foreground);
    background: var(--vscode-editor-background);
    padding: 16px;
    line-height: 1.5;
  }
  .file-name {
    font-size: 0.85em;
    opacity: 0.6;
    margin-bottom: 8px;
    word-break: break-all;
  }
  .badge {
    display: inline-block;
    font-size: 0.75em;
    font-weight: 600;
    padding: 2px 8px;
    border-radius: 3px;
    margin-bottom: 12px;
  }
  .badge.sd {
    background: var(--vscode-textLink-foreground);
    color: var(--vscode-editor-background);
  }
  .badge.comfyui {
    background: var(--vscode-charts-orange, #ff9800);
    color: #fff;
  }
  .badge.video {
    background: var(--vscode-charts-purple, #9c27b0);
    color: #fff;
  }
  .badge.exif {
    background: var(--vscode-charts-green, #4caf50);
    color: #fff;
  }
  h2 {
    color: var(--vscode-foreground);
    font-size: 1.1em;
    margin: 16px 0 8px;
    border-bottom: 1px solid var(--vscode-widget-border);
    padding-bottom: 4px;
  }
  .prompt-block {
    background: var(--vscode-textBlockQuote-background);
    border-left: 3px solid var(--vscode-textLink-foreground);
    padding: 8px 12px;
    margin: 8px 0;
    white-space: pre-wrap;
    word-break: break-word;
    font-size: 0.95em;
  }
  .negative .prompt-block {
    border-left-color: var(--vscode-errorForeground);
  }
  .raw-json {
    font-family: var(--vscode-editor-font-family, monospace);
    font-size: 0.85em;
    max-height: 400px;
    overflow: auto;
  }
  table {
    border-collapse: collapse;
    width: 100%;
    margin: 8px 0;
  }
  td {
    padding: 4px 8px;
    border-bottom: 1px solid var(--vscode-widget-border);
  }
  td.key {
    font-weight: bold;
    white-space: nowrap;
    width: 1%;
    color: var(--vscode-textLink-foreground);
  }
  td.value {
    word-break: break-all;
  }
  td.copy-cell {
    width: 1%;
    padding: 2px 4px;
  }
  .copy-row-btn {
    background: var(--vscode-button-secondaryBackground, rgba(255,255,255,0.08));
    color: var(--vscode-button-secondaryForeground, var(--vscode-foreground));
    border: 1px solid var(--vscode-panel-border, transparent);
    border-radius: 2px;
    padding: 1px 6px;
    cursor: pointer;
    font-size: 0.75em;
    opacity: 0.5;
    transition: opacity 0.15s;
  }
  tr:hover .copy-row-btn {
    opacity: 1;
  }
  .copy-row-btn:hover {
    background: var(--vscode-button-secondaryHoverBackground, rgba(255,255,255,0.15));
  }
  .copy-btn {
    background: var(--vscode-button-secondaryBackground, rgba(255,255,255,0.08));
    color: var(--vscode-button-secondaryForeground, var(--vscode-foreground));
    border: 1px solid var(--vscode-panel-border, transparent);
    border-radius: 2px;
    padding: 1px 6px;
    cursor: pointer;
    font-size: 0.75em;
    opacity: 0.5;
    transition: opacity 0.15s;
    margin-left: 8px;
  }
  .copy-btn:hover {
    opacity: 1;
    background: var(--vscode-button-secondaryHoverBackground, rgba(255,255,255,0.15));
  }
  .section-header {
    display: flex;
    align-items: baseline;
  }
  .section-header h2 {
    margin-bottom: 0;
    border-bottom: none;
    padding-bottom: 0;
  }
  details {
    margin: 8px 0;
  }
  .export-bar {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin: 0 0 8px;
  }
  .export-btn {
    background: var(--vscode-button-background);
    color: var(--vscode-button-foreground);
    border: none;
    border-radius: 2px;
    padding: 4px 10px;
    cursor: pointer;
    font-size: 0.85em;
  }
  .export-btn:hover {
    background: var(--vscode-button-hoverBackground);
  }
  .export-btn.secondary {
    background: var(--vscode-button-secondaryBackground);
    color: var(--vscode-button-secondaryForeground);
  }
  .export-btn.secondary:hover {
    background: var(--vscode-button-secondaryHoverBackground);
  }
  .note {
    font-size: 0.85em;
    opacity: 0.7;
    margin-bottom: 8px;
  }
  .nodes-list {
    margin-top: 6px;
  }
  .node {
    border: 1px solid var(--vscode-widget-border);
    border-radius: 3px;
    margin: 6px 0;
    padding: 4px 8px;
  }
  .node:target {
    border-color: var(--vscode-focusBorder);
  }
  .node table {
    margin: 4px 0 0;
  }
  .node-id {
    font-family: var(--vscode-editor-font-family, monospace);
    opacity: 0.6;
  }
  .node-class {
    font-weight: bold;
    color: var(--vscode-charts-orange, #ff9800);
  }
  .node-title {
    opacity: 0.7;
    font-style: italic;
  }
  td.link a {
    color: var(--vscode-textLink-foreground);
    text-decoration: none;
  }
  td.link a:hover {
    text-decoration: underline;
  }
  .slot {
    opacity: 0.5;
    font-size: 0.85em;
  }
  summary {
    cursor: pointer;
    font-weight: bold;
    color: var(--vscode-foreground);
  }
</style>`;
  }

  private _dispose(): void {
    MetadataPanel._instance = undefined;
    this._currentComfyUI = undefined;
    for (const d of this._disposables) {
      d.dispose();
    }
    this._disposables = [];
  }
}
