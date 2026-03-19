import * as vscode from 'vscode';
import * as path from 'path';
import { MediaFile } from './mediaUtils';

export const SIZE_MAP: Record<string, number> = {
  small: 80,
  medium: 120,
  large: 180,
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

export function renderThumbnail(webview: vscode.Webview, file: MediaFile, size: number): string {
  const fileUri = webview.asWebviewUri(vscode.Uri.file(file.fullPath));
  const shortName = path.basename(file.name, path.extname(file.name));
  const escapedName = escapeHtml(shortName);
  const escapedPath = escapeHtml(file.fullPath);

  const context = escapeHtml(JSON.stringify({
    webviewSection: 'thumbnail',
    filePath: file.fullPath,
    preventDefaultContextMenuItems: true,
  }));

  if (file.type === 'video') {
    return `<div class="thumb" data-path="${escapedPath}" data-vscode-context="${context}" title="${escapeHtml(file.name)}">
        <div class="thumb-inner">
          <video src="${fileUri}" muted preload="metadata"></video>
          <span class="badge">VIDEO</span>
        </div>
        <div class="thumb-name">${escapedName}</div>
      </div>`;
  }

  return `<div class="thumb" data-path="${escapedPath}" data-vscode-context="${context}" title="${escapeHtml(file.name)}">
      <div class="thumb-inner">
        <img src="${fileUri}" loading="lazy" alt="${escapedName}">
      </div>
      <div class="thumb-name">${escapedName}</div>
    </div>`;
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

  const nonce = getNonce();
  const thumbnailsHtml = files.length > 0
    ? files.map((f) => renderThumbnail(webview, f, size)).join('\n')
    : '<p class="empty">No media files in this folder</p>';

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
