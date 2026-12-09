import * as vscode from 'vscode';
import * as path from 'path';
import { ALL_FILE_TYPES, MediaFile, MediaType } from './mediaUtils';
import { getEnabledFileTypes } from './thumbnailSettings';

export const SIZE_MAP: Record<string, number> = {
  small: 80,
  medium: 120,
  large: 180,
};

const FILE_TYPE_LABELS: Record<MediaType, string> = {
  image: 'Image',
  video: 'Video',
  json: 'JSON',
};

export function getNonce(): string {
  let text = '';
  const possible = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  for (let i = 0; i < 32; i++) {
    text += possible.charAt(Math.floor(Math.random() * possible.length));
  }
  return text;
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** タイルに表示する名前（JSON は `.workflow` / `.api` を区別できるよう `.json` だけ除く） */
function getDisplayName(file: MediaFile): string {
  return file.type === 'json'
    ? file.name.replace(/\.json$/i, '')
    : path.basename(file.name, path.extname(file.name));
}

/** サムネイル部分（img / video / JSON プレースホルダ）+ バッジ */
function renderThumbnailInner(webview: vscode.Webview, file: MediaFile, altText: string): string {
  if (file.type === 'json') {
    const badge = '<span class="badge">JSON</span>';
    if (!file.thumbnailPath) {
      return `<div class="json-placeholder" aria-hidden="true">{ }</div>${badge}`;
    }
    const thumbUri = webview.asWebviewUri(vscode.Uri.file(file.thumbnailPath));
    return file.thumbnailType === 'video'
      ? `<video src="${thumbUri}" muted preload="metadata"></video>${badge}`
      : `<img src="${thumbUri}" loading="lazy" alt="${altText}">${badge}`;
  }
  const fileUri = webview.asWebviewUri(vscode.Uri.file(file.fullPath));
  return file.type === 'video'
    ? `<video src="${fileUri}" muted preload="metadata"></video><span class="badge">VIDEO</span>`
    : `<img src="${fileUri}" loading="lazy" alt="${altText}">`;
}

export function renderThumbnail(webview: vscode.Webview, file: MediaFile, _size: number): string {
  const escapedName = escapeHtml(getDisplayName(file));
  const escapedPath = escapeHtml(file.fullPath);

  const context = escapeHtml(JSON.stringify({
    webviewSection: 'thumbnail',
    filePath: file.fullPath,
    preventDefaultContextMenuItems: true,
  }));

  return `<div class="thumb" data-path="${escapedPath}" data-type="${file.type}" data-vscode-context="${context}" title="${escapeHtml(file.name)}">
      <div class="thumb-inner">
        ${renderThumbnailInner(webview, file, escapedName)}
      </div>
      <div class="thumb-name">${escapedName}</div>
    </div>`;
}

/** フィルターアイコン: 絞り込み中は塗りつぶし、全種別表示（絞り込みなし）は線のみ */
function filterIconSvg(filtered: boolean): string {
  const paint = filtered
    ? 'fill="currentColor"'
    : 'fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"';
  return `<svg class="filter-icon" width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">`
    + `<path ${paint} d="M1.5 2h13l-5 6v5.5l-3 1.5V8z"/></svg>`;
}

/** ツールチップ用の表示中の種別 */
function filterSummary(enabled: readonly MediaType[]): string {
  return enabled.map((t) => FILE_TYPE_LABELS[t]).join(', ');
}

/** 種別フィルター: アイコンボタン + チェックボックスのドロップダウン */
function renderTypeFilter(enabled: readonly MediaType[]): string {
  const items = ALL_FILE_TYPES.map((t) => {
    const checked = enabled.includes(t);
    // 最後の 1 つは外せない
    const locked = checked && enabled.length === 1;
    return `<label class="filter-item${locked ? ' locked' : ''}" title="${locked ? 'At least one type must be shown' : `Show ${FILE_TYPE_LABELS[t]} files`}">
        <input type="checkbox" class="type-check" data-type="${t}"${checked ? ' checked' : ''}${locked ? ' disabled' : ''}>
        <span>${FILE_TYPE_LABELS[t]}</span>
      </label>`;
  }).join('');
  const filtered = enabled.length < ALL_FILE_TYPES.length;
  const label = escapeHtml(`Filter file types (${filtered ? `showing ${filterSummary(enabled)}` : 'all'})`);
  return `<div class="type-filter">
      <button type="button" id="filterButton" class="filter-button${filtered ? ' active' : ''}" aria-haspopup="true" aria-expanded="false"
        aria-controls="filterMenu" aria-label="${label}" title="${label}">${filterIconSvg(filtered)}</button>
      <div id="filterMenu" class="filter-menu" role="group" aria-label="File types" hidden>${items}</div>
    </div>`;
}

function renderEmptyMessage(enabled: readonly MediaType[]): string {
  const labels = enabled.map((t) => FILE_TYPE_LABELS[t]).join(', ');
  return `<p class="empty">No files match the filter (${escapeHtml(labels)})</p>`;
}

export function generateThumbnailGridHtml(
  webview: vscode.Webview,
  files: MediaFile[],
  currentDir: string | undefined
): string {
  const config = vscode.workspace.getConfiguration('imageThumbnails');
  const sizeKey = config.get<string>('thumbnailSize', 'medium');
  const size = SIZE_MAP[sizeKey] || 120;
  const fit = config.get<string>('thumbnailFit', 'crop');

  let thumbCss: string;
  let mediaCss: string;
  if (fit === 'fitHeight') {
    thumbCss = `width: auto; max-width: ${size * 3}px;`;
    mediaCss = `width: auto; height: ${size}px; object-fit: contain;`;
  } else if (fit === 'fitWidth') {
    thumbCss = `width: ${size}px;`;
    mediaCss = `width: 100%; height: auto; object-fit: contain;`;
  } else if (fit === 'fitCenter') {
    thumbCss = `width: ${size}px;`;
    mediaCss = `max-width: 100%; max-height: ${size}px; width: auto; height: auto; object-fit: contain;`;
  } else {
    // crop (default)
    thumbCss = `width: ${size}px;`;
    mediaCss = `width: 100%; height: ${size}px; object-fit: cover;`;
  }
  const thumbInnerCss = fit === 'fitCenter'
    ? `height: ${size}px; display: flex; align-items: center; justify-content: center;`
    : ``;

  const enabledTypes = getEnabledFileTypes();
  const nonce = getNonce();
  const thumbnailsHtml = files.length > 0
    ? files.map((f) => renderThumbnail(webview, f, size)).join('\n')
    : renderEmptyMessage(enabledTypes);

  const dirLabel = currentDir
    ? path.basename(currentDir)
    : 'No folder selected';

  const sizeOptions = ['small', 'medium', 'large'].map(
    (s) => `<option value="${s}"${s === sizeKey ? ' selected' : ''}>${s}</option>`
  ).join('');
  const fitOptions = ['crop', 'fitHeight', 'fitWidth', 'fitCenter'].map(
    (f) => `<option value="${f}"${f === fit ? ' selected' : ''}>${f}</option>`
  ).join('');

  return /* html */ `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy"
    content="default-src 'none'; img-src ${webview.cspSource} data:; media-src ${webview.cspSource}; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <style>
    body {
      margin: 0;
      padding: 4px;
      background: transparent;
      color: var(--vscode-foreground);
      font-family: var(--vscode-font-family);
      font-size: var(--vscode-font-size);
    }
    .toolbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      padding: 4px 6px;
      font-size: 11px;
    }
    .toolbar label {
      opacity: 0.7;
    }
    .toolbar select {
      background: var(--vscode-dropdown-background, var(--vscode-input-background));
      color: var(--vscode-dropdown-foreground, var(--vscode-foreground));
      border: 1px solid var(--vscode-dropdown-border, var(--vscode-input-border, transparent));
      border-radius: 2px;
      padding: 1px 4px;
      font-size: 11px;
      font-family: var(--vscode-font-family);
    }
    .type-filter {
      position: relative;
      display: inline-block;
    }
    /* 絞り込みなし（All）: 線のみのアイコンを薄く表示 */
    .filter-button {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 22px;
      height: 20px;
      padding: 0;
      background: transparent;
      color: var(--vscode-icon-foreground, var(--vscode-foreground));
      border: 1px solid transparent;
      border-radius: 3px;
      cursor: pointer;
      opacity: 0.6;
    }
    .filter-button:hover,
    .filter-button[aria-expanded="true"] {
      opacity: 1;
      background: var(--vscode-toolbar-hoverBackground, rgba(128, 128, 128, 0.2));
    }
    /* 絞り込み中: VS Code の検索オプション（Aa 等）がオンのときと同じ配色 */
    .filter-button.active {
      opacity: 1;
      color: var(--vscode-inputOption-activeForeground, var(--vscode-button-foreground, #fff));
      background: var(--vscode-inputOption-activeBackground, rgba(0, 120, 212, 0.4));
      border-color: var(--vscode-inputOption-activeBorder, var(--vscode-focusBorder, #0078d4));
    }
    .filter-button:focus-visible {
      outline: 1px solid var(--vscode-focusBorder);
      outline-offset: 1px;
    }
    .filter-icon {
      flex-shrink: 0;
    }
    .filter-menu {
      position: absolute;
      top: calc(100% + 2px);
      left: 0;
      z-index: 10;
      min-width: 110px;
      padding: 4px 0;
      /* 背景が透けるとサムネイルのバッジが重なって見えるため、必ず不透明色にする */
      background: var(--vscode-menu-background, var(--vscode-dropdown-background, var(--vscode-editor-background, #252526)));
      color: var(--vscode-menu-foreground, var(--vscode-foreground));
      border: 1px solid var(--vscode-menu-border, var(--vscode-dropdown-border, transparent));
      border-radius: 3px;
      box-shadow: 0 2px 8px var(--vscode-widget-shadow, rgba(0, 0, 0, 0.36));
    }
    .filter-menu[hidden] {
      display: none;
    }
    .filter-item {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 3px 10px;
      cursor: pointer;
      opacity: 1;
    }
    .toolbar .filter-item {
      opacity: 1;
    }
    .filter-item:hover {
      background: var(--vscode-menu-selectionBackground, var(--vscode-list-hoverBackground));
      color: var(--vscode-menu-selectionForeground, inherit);
    }
    .filter-item.locked {
      cursor: default;
      opacity: 0.6;
    }
    .toolbar .filter-item.locked {
      opacity: 0.6;
    }
    .filter-item input {
      margin: 0;
      accent-color: var(--vscode-checkbox-selectBackground, var(--vscode-button-background));
    }
    .json-placeholder {
      width: ${size}px;
      max-width: 100%;
      height: ${size}px;
      display: flex;
      align-items: center;
      justify-content: center;
      font-family: var(--vscode-editor-font-family, monospace);
      font-size: ${Math.round(size * 0.3)}px;
      font-weight: bold;
      color: var(--vscode-descriptionForeground, var(--vscode-foreground));
      background: var(--vscode-editorWidget-background, var(--vscode-editor-background));
    }
    .dir-label {
      padding: 0 6px 4px;
      font-size: 11px;
      opacity: 0.7;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .grid {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      padding: 4px;
    }
    .thumb {
      ${thumbCss}
      cursor: pointer;
      border-radius: 4px;
      overflow: hidden;
      background: var(--vscode-editor-background);
      border: 1px solid var(--vscode-panel-border, transparent);
      transition: border-color 0.15s;
    }
    .thumb:hover {
      border-color: var(--vscode-focusBorder);
    }
    .thumb.selected {
      border-color: var(--vscode-focusBorder);
      box-shadow: 0 0 0 1px var(--vscode-focusBorder);
    }
    .thumb img, .thumb video {
      ${mediaCss}
      display: block;
    }
    .thumb-name {
      padding: 2px 4px;
      font-size: 10px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      text-align: center;
    }
    .empty {
      padding: 20px;
      text-align: center;
      opacity: 0.5;
    }
    .badge {
      position: absolute;
      top: 2px;
      right: 2px;
      background: rgba(0,0,0,0.6);
      color: #fff;
      font-size: 9px;
      padding: 1px 4px;
      border-radius: 3px;
    }
    .thumb-inner {
      position: relative;
      ${thumbInnerCss}
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <label>Size</label>
    <select id="sizeSelect">${sizeOptions}</select>
    <label>Fit</label>
    <select id="fitSelect">${fitOptions}</select>
    ${renderTypeFilter(enabledTypes)}
  </div>
  <div class="dir-label" title="${escapeHtml(currentDir || '')}">${escapeHtml(dirLabel)}</div>
  <div class="grid" data-vscode-context="${escapeHtml(JSON.stringify({ webviewSection: 'grid', preventDefaultContextMenuItems: true }))}">
    ${thumbnailsHtml}
  </div>
  <script nonce="${nonce}">
    const vscode = acquireVsCodeApi();
    function selectThumb(filePath) {
      document.querySelectorAll('.thumb.selected').forEach(el => el.classList.remove('selected'));
      if (filePath) {
        const target = document.querySelector('.thumb[data-path="' + CSS.escape(filePath) + '"]')
          || document.querySelector('[data-path="' + filePath + '"]');
        if (target) {
          target.classList.add('selected');
          target.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        }
      }
    }
    document.querySelectorAll('.thumb').forEach(el => {
      el.addEventListener('click', () => {
        selectThumb(el.dataset.path);
        vscode.postMessage({ command: 'openFile', filePath: el.dataset.path });
      });
    });
    document.getElementById('sizeSelect').addEventListener('change', (e) => {
      vscode.postMessage({ command: 'changeSetting', key: 'thumbnailSize', value: e.target.value });
    });
    document.getElementById('fitSelect').addEventListener('change', (e) => {
      vscode.postMessage({ command: 'changeSetting', key: 'thumbnailFit', value: e.target.value });
    });
    // 種別フィルター: アイコンでドロップダウンを開閉し、チェックで即時反映
    // 設定変更で HTML が描き直されるため、開いていた状態は webview の state で引き継ぐ
    const filterButton = document.getElementById('filterButton');
    const filterMenu = document.getElementById('filterMenu');
    const typeChecks = Array.from(document.querySelectorAll('.type-check'));
    function setFilterOpen(open, focusType) {
      filterMenu.hidden = !open;
      filterButton.setAttribute('aria-expanded', String(open));
      vscode.setState({ ...(vscode.getState() || {}), filterOpen: open, filterFocus: open ? focusType : undefined });
      if (open) {
        const target = typeChecks.find(c => c.dataset.type === focusType && !c.disabled)
          || typeChecks.find(c => !c.disabled);
        if (target) { target.focus(); }
      }
    }
    filterButton.addEventListener('click', (e) => {
      e.stopPropagation();
      setFilterOpen(filterMenu.hidden);
    });
    filterMenu.addEventListener('click', (e) => e.stopPropagation());
    document.addEventListener('click', () => {
      if (!filterMenu.hidden) { setFilterOpen(false); }
    });
    filterMenu.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        setFilterOpen(false);
        filterButton.focus();
      }
      // メニュー内のキー操作をグリッドのショートカット（Delete 等）へ渡さない
      e.stopPropagation();
    });
    typeChecks.forEach(check => {
      check.addEventListener('change', () => {
        const next = typeChecks.filter(c => c.checked).map(c => c.dataset.type);
        if (next.length === 0) {
          check.checked = true; // 最後の 1 つは外せない
          return;
        }
        vscode.setState({ ...(vscode.getState() || {}), filterOpen: true, filterFocus: check.dataset.type });
        vscode.postMessage({ command: 'changeSetting', key: 'fileTypes', value: next });
      });
    });
    const savedState = vscode.getState() || {};
    if (savedState.filterOpen) {
      setFilterOpen(true, savedState.filterFocus);
    }
    window.addEventListener('message', (e) => {
      const msg = e.data;
      if (msg.command === 'selectFile') {
        selectThumb(msg.filePath);
      }
    });
    // Keyboard shortcuts: Ctrl+X, Ctrl+C, Ctrl+V, Ctrl+Z, Delete
    function getSelectedPath() {
      const sel = document.querySelector('.thumb.selected');
      return sel ? sel.dataset.path : null;
    }
    document.addEventListener('keydown', (e) => {
      const ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && e.key === 'x') {
        const p = getSelectedPath();
        if (p) { vscode.postMessage({ command: 'cutFile', filePath: p }); }
        e.preventDefault();
      } else if (ctrl && e.key === 'c') {
        const p = getSelectedPath();
        if (p) { vscode.postMessage({ command: 'copyFile', filePath: p }); }
        e.preventDefault();
      } else if (ctrl && e.key === 'v') {
        vscode.postMessage({ command: 'pasteFile' });
        e.preventDefault();
      } else if (ctrl && e.key === 'z') {
        vscode.postMessage({ command: 'undo' });
        e.preventDefault();
      } else if (e.key === 'Delete') {
        const p = getSelectedPath();
        if (p) { vscode.postMessage({ command: 'deleteFile', filePath: p }); }
        e.preventDefault();
      }
    });
  </script>
</body>
</html>`;
}
