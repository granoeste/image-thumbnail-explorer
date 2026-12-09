import * as vscode from 'vscode';
import * as path from 'path';
import { MediaFile } from './mediaUtils';
import { MetadataPanel } from './metadataPanel';

function getNonce(): string {
  let text = '';
  const possible = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  for (let i = 0; i < 32; i++) {
    text += possible.charAt(Math.floor(Math.random() * possible.length));
  }
  return text;
}

export class PreviewPanel {
  private static _instance: PreviewPanel | undefined;
  private static _onNavigate: ((filePath: string) => void) | undefined;
  private readonly _panel: vscode.WebviewPanel;
  private _files: MediaFile[] = [];
  private _currentIndex = 0;
  private _metadataVisible = true;
  /** サイドバー表示で Info を自動オフにした場合、サイドバー非表示時に Info を戻すか */
  private _restoreMetadata = false;
  private _disposables: vscode.Disposable[] = [];
  /** セカンダリサイドバーのメタデータビューが表示中か */
  private static _metadataSidebarVisible = false;

  /**
   * セカンダリサイドバーのメタデータビューの表示状態を通知する。
   * 表示中は Info（エディタ側メタデータパネル）をオフにし、非表示になったら元に戻す。
   */
  public static setMetadataSidebarVisible(visible: boolean): void {
    if (PreviewPanel._metadataSidebarVisible === visible) {
      return;
    }
    PreviewPanel._metadataSidebarVisible = visible;
    const inst = PreviewPanel._instance;
    if (!inst) {
      return;
    }
    if (visible) {
      inst._restoreMetadata = inst._metadataVisible;
      if (inst._metadataVisible) {
        inst._setMetadataVisible(false);
      }
    } else if (inst._restoreMetadata) {
      inst._restoreMetadata = false;
      inst._setMetadataVisible(true);
    }
  }

  /** Register a callback invoked whenever the previewed file changes */
  public static onDidNavigate(callback: (filePath: string) => void): void {
    PreviewPanel._onNavigate = callback;
  }

  public static show(
    extensionUri: vscode.Uri,
    files: MediaFile[],
    index: number,
    column: vscode.ViewColumn = vscode.ViewColumn.One
  ): PreviewPanel {
    const file = files[index];

    if (PreviewPanel._instance) {
      PreviewPanel._instance._files = files;
      PreviewPanel._instance._currentIndex = index;
      PreviewPanel._instance._panel.reveal(column);
      PreviewPanel._instance._update();
      return PreviewPanel._instance;
    }

    const panel = vscode.window.createWebviewPanel(
      'imageThumbnails.preview',
      file.name,
      column,
      {
        enableScripts: true,
        localResourceRoots: PreviewPanel._getResourceRoots(files),
        retainContextWhenHidden: true,
      }
    );

    const instance = new PreviewPanel(panel, extensionUri, files, index);
    PreviewPanel._instance = instance;
    return instance;
  }

  private constructor(
    panel: vscode.WebviewPanel,
    private readonly _extensionUri: vscode.Uri,
    files: MediaFile[],
    index: number
  ) {
    this._panel = panel;
    this._files = files;
    this._currentIndex = index;

    // サイドバーにメタデータ表示中なら Info はオフで開始（非表示になったらオンに戻す）
    if (PreviewPanel._metadataSidebarVisible) {
      this._metadataVisible = false;
      this._restoreMetadata = true;
    }

    this._panel.onDidDispose(() => this._dispose(), null, this._disposables);

    this._panel.webview.onDidReceiveMessage(
      (msg) => {
        switch (msg.command) {
          case 'navigate':
            this._navigate(msg.delta);
            break;
          case 'openExternal':
            vscode.commands.executeCommand(
              'revealFileInOS',
              vscode.Uri.file(this._files[this._currentIndex].fullPath)
            );
            break;
          case 'openInEditor':
            this._openCurrentInEditor();
            break;
          case 'toggleMetadata':
            // ユーザーの明示的な操作を優先（サイドバー連動の自動復元は行わない）
            this._restoreMetadata = false;
            this._setMetadataVisible(!this._metadataVisible);
            break;
        }
      },
      null,
      this._disposables
    );

    this._update();
  }

  /** JSON エントリをテキストエディタで開く（パスは webview からではなく現在のエントリを使う） */
  private _openCurrentInEditor(): void {
    const file = this._files[this._currentIndex];
    if (!file || file.type !== 'json') {
      return;
    }
    vscode.window.showTextDocument(vscode.Uri.file(file.fullPath), {
      preview: true,
      viewColumn: vscode.ViewColumn.Active,
    }).then(undefined, (err: unknown) => {
      const message = err instanceof Error ? err.message : String(err);
      vscode.window.showErrorMessage(`Failed to open ${file.name}: ${message}`);
    });
  }

  private _setMetadataVisible(visible: boolean): void {
    this._metadataVisible = visible;
    if (visible) {
      MetadataPanel.show(this._files[this._currentIndex].fullPath);
    } else {
      MetadataPanel.hide();
    }
    this._panel.webview.postMessage({ command: 'setMetadataActive', active: visible });
  }

  private _navigate(delta: number): void {
    const newIndex = this._currentIndex + delta;
    if (newIndex < 0 || newIndex >= this._files.length) {
      return;
    }
    this._currentIndex = newIndex;
    this._update();
  }

  private _update(): void {
    const file = this._files[this._currentIndex];
    this._panel.title = file.name;

    // Update resource roots for the current files
    this._panel.webview.options = {
      enableScripts: true,
      localResourceRoots: PreviewPanel._getResourceRoots(this._files),
    };

    this._panel.webview.html = this._getHtml(file);

    // Show/update metadata alongside if visible
    if (this._metadataVisible) {
      MetadataPanel.show(file.fullPath);
    }

    // Notify thumbnail grid of current file
    PreviewPanel._onNavigate?.(file.fullPath);
  }

  private _getHtml(file: MediaFile): string {
    const webview = this._panel.webview;
    const fileUri = webview.asWebviewUri(vscode.Uri.file(file.fullPath));
    const nonce = getNonce();
    const isVideo = file.type === 'video';
    const isJson = file.type === 'json';
    const counter = `${this._currentIndex + 1} / ${this._files.length}`;
    const escapedName = this._escapeHtml(file.name);
    const hasPrev = this._currentIndex > 0;
    const hasNext = this._currentIndex < this._files.length - 1;

    const mediaHtml = isJson
      ? this._getJsonCardHtml(escapedName)
      : isVideo
        ? `<video id="media" src="${fileUri}" controls autoplay muted></video>`
        : `<img id="media" src="${fileUri}" alt="${escapedName}" draggable="false">`;
    // JSON カードではズーム系ボタンは無効
    const zoomDisabled = isJson ? 'disabled' : '';

    return /* html */ `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy"
    content="default-src 'none'; img-src ${webview.cspSource} data:; media-src ${webview.cspSource}; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    html, body {
      width: 100%; height: 100%;
      overflow: hidden;
      background: var(--vscode-editor-background);
      color: var(--vscode-foreground);
      font-family: var(--vscode-font-family);
      user-select: none;
    }

    /* ── Layout ── */
    .container {
      display: flex;
      flex-direction: column;
      width: 100%; height: 100%;
    }
    .media-area {
      flex: 1;
      overflow: hidden;
      position: relative;
      cursor: grab;
    }
    .media-area.dragging { cursor: grabbing; }
    .media-area.json-mode { cursor: default; }

    /* ── JSON card ── */
    .json-card {
      position: absolute;
      inset: 0;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .json-card-box {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 10px;
      max-width: 80%;
      padding: 24px 32px;
      border: 1px solid var(--vscode-panel-border, rgba(255,255,255,0.15));
      border-radius: 6px;
      background: var(--vscode-editorWidget-background, var(--vscode-sideBar-background));
      text-align: center;
    }
    .json-card-icon {
      font-family: var(--vscode-editor-font-family, monospace);
      font-size: 48px;
      font-weight: bold;
      color: var(--vscode-descriptionForeground, var(--vscode-foreground));
    }
    .json-card-name {
      font-weight: 600;
      word-break: break-all;
    }
    .json-card-label {
      font-size: 12px;
      opacity: 0.7;
    }

    /* ── Media ── */
    #media {
      position: absolute;
      top: 0;
      left: 0;
      max-width: none;
      max-height: none;
      transform-origin: 0 0;
      transition: none;
    }
    img#media { image-rendering: auto; }

    /* ── Bottom bar ── */
    .bottom-bar {
      display: flex;
      align-items: center;
      padding: 0 12px;
      background: var(--vscode-sideBar-background, var(--vscode-editor-background));
      border-top: 1px solid var(--vscode-panel-border, transparent);
      font-size: 12px;
      height: 36px;
      flex-shrink: 0;
    }
    .nav-area {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
    }
    .file-info {
      flex: 1 1 0;
      min-width: 0;
      overflow: hidden;
      text-align: center;
      padding: 0 8px;
    }
    .file-name {
      display: block;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      font-weight: 500;
    }
    .zoom-area {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
    }

    /* ── Buttons ── */
    button {
      background: var(--vscode-button-secondaryBackground, rgba(255,255,255,0.08));
      color: var(--vscode-button-secondaryForeground, var(--vscode-foreground));
      border: 1px solid var(--vscode-panel-border, transparent);
      border-radius: 4px;
      padding: 3px 8px;
      font-size: 12px;
      cursor: pointer;
      line-height: 1.4;
      font-family: var(--vscode-font-family);
    }
    button:hover {
      background: var(--vscode-button-secondaryHoverBackground, rgba(255,255,255,0.15));
    }
    button:disabled {
      opacity: 0.35;
      cursor: default;
    }
    .counter {
      font-size: 11px;
      opacity: 0.7;
      white-space: nowrap;
    }
    .zoom-label {
      font-size: 11px;
      min-width: 40px;
      text-align: center;
      opacity: 0.7;
    }
    .separator {
      width: 1px;
      height: 18px;
      background: var(--vscode-panel-border, rgba(255,255,255,0.15));
      margin: 0 2px;
    }
    button.active {
      background: var(--vscode-button-secondaryBackground, rgba(255,255,255,0.08));
      color: var(--vscode-textLink-foreground);
      border-color: var(--vscode-textLink-foreground);
    }
    button.active:hover {
      background: var(--vscode-button-secondaryHoverBackground, rgba(255,255,255,0.15));
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="media-area${isJson ? ' json-mode' : ''}" id="mediaArea">
      ${mediaHtml}
    </div>
    <div class="bottom-bar">
      <div class="nav-area">
        <button id="prevBtn" ${hasPrev ? '' : 'disabled'} title="Previous (← or scroll up)">&#9664;</button>
        <span class="counter">${counter}</span>
        <button id="nextBtn" ${hasNext ? '' : 'disabled'} title="Next (→ or scroll down)">&#9654;</button>
      </div>
      <div class="file-info">
        <span class="file-name" title="${escapedName}">${escapedName}</span>
      </div>
      <div class="zoom-area">
        <button id="zoomOutBtn" title="Zoom out (-)" ${zoomDisabled}>&#8722;</button>
        <span class="zoom-label" id="zoomLabel">${isJson ? '&#8212;' : 'Fit'}</span>
        <button id="zoomInBtn" title="Zoom in (+)" ${zoomDisabled}>&#43;</button>
        <button id="zoomFitBtn" title="Fit to view (0)" ${zoomDisabled}>Fit</button>
        <button id="zoom100Btn" title="Actual size (1)" ${zoomDisabled}>1:1</button>
        <span class="separator"></span>
        <button id="metadataBtn" class="${this._metadataVisible ? 'active' : ''}" title="Toggle metadata panel (i)">&#9432; Info</button>
      </div>
    </div>
  </div>

  <script nonce="${nonce}">
    const vscode = acquireVsCodeApi();
    const mediaArea = document.getElementById('mediaArea');
    const media = document.getElementById('media');
    const zoomLabel = document.getElementById('zoomLabel');
    const prevBtn = document.getElementById('prevBtn');
    const nextBtn = document.getElementById('nextBtn');
    const isVideo = ${isVideo};
    // JSON カードでは #media が無いため、ズーム・パン系は何もしない
    const hasMedia = !!media;

    // ── Zoom state ──
    let scale = 1;
    let panX = 0, panY = 0;
    let fitScale = 1;
    let isFitMode = true;

    function calcFitScale() {
      if (!hasMedia) { return 1; }
      const aw = mediaArea.clientWidth;
      const ah = mediaArea.clientHeight;
      let mw, mh;
      if (isVideo) {
        mw = media.videoWidth || media.offsetWidth || aw;
        mh = media.videoHeight || media.offsetHeight || ah;
      } else {
        mw = media.naturalWidth || aw;
        mh = media.naturalHeight || ah;
      }
      if (mw === 0 || mh === 0) { return 1; }
      return Math.min(aw / mw, ah / mh, 1);
    }

    function applyTransform() {
      if (!hasMedia) { return; }
      media.style.transform = 'translate(' + panX + 'px,' + panY + 'px) scale(' + scale + ')';
      if (isFitMode) {
        zoomLabel.textContent = 'Fit';
      } else {
        zoomLabel.textContent = Math.round(scale * 100) + '%';
      }
    }

    function fitToView() {
      if (!hasMedia) { return; }
      fitScale = calcFitScale();
      scale = fitScale;
      isFitMode = true;
      centerMedia();
    }

    function centerMedia() {
      if (!hasMedia) { return; }
      const aw = mediaArea.clientWidth;
      const ah = mediaArea.clientHeight;
      let mw, mh;
      if (isVideo) {
        mw = media.videoWidth || media.offsetWidth || aw;
        mh = media.videoHeight || media.offsetHeight || ah;
      } else {
        mw = media.naturalWidth || aw;
        mh = media.naturalHeight || ah;
      }
      panX = (aw - mw * scale) / 2;
      panY = (ah - mh * scale) / 2;
      applyTransform();
    }

    function zoomTo(newScale, pivotX, pivotY) {
      if (!hasMedia) { return; }
      const minScale = fitScale * 0.1;
      const maxScale = 20;
      newScale = Math.max(minScale, Math.min(maxScale, newScale));

      // Zoom toward pivot point
      const ratio = newScale / scale;
      panX = pivotX - ratio * (pivotX - panX);
      panY = pivotY - ratio * (pivotY - panY);
      scale = newScale;
      isFitMode = false;
      applyTransform();
    }

    // ── Init ──
    function init() {
      fitToView();
    }

    if (!hasMedia) {
      // JSON カード: 初期化不要
    } else if (isVideo) {
      media.addEventListener('loadedmetadata', init);
    } else {
      if (media.complete && media.naturalWidth > 0) {
        init();
      } else {
        media.addEventListener('load', init);
      }
    }

    // Handle resize
    const resizeObserver = new ResizeObserver(() => {
      if (isFitMode) { fitToView(); }
    });
    resizeObserver.observe(mediaArea);

    // ── Mouse wheel on media area: navigate or zoom ──
    mediaArea.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        // Ctrl+scroll → zoom
        const rect = mediaArea.getBoundingClientRect();
        const pivotX = e.clientX - rect.left;
        const pivotY = e.clientY - rect.top;
        const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
        zoomTo(scale * factor, pivotX, pivotY);
      } else {
        // Scroll → navigate
        if (e.deltaY < 0) { navigate(-1); }
        else if (e.deltaY > 0) { navigate(1); }
      }
    }, { passive: false });

    // ── Pan with mouse drag ──
    let isDragging = false;
    let dragStartX = 0, dragStartY = 0;
    let panStartX = 0, panStartY = 0;

    mediaArea.addEventListener('mousedown', (e) => {
      if (!hasMedia || e.button !== 0) { return; }
      isDragging = true;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      panStartX = panX;
      panStartY = panY;
      mediaArea.classList.add('dragging');
      e.preventDefault();
    });

    window.addEventListener('mousemove', (e) => {
      if (!isDragging) { return; }
      panX = panStartX + (e.clientX - dragStartX);
      panY = panStartY + (e.clientY - dragStartY);
      applyTransform();
    });

    window.addEventListener('mouseup', () => {
      isDragging = false;
      mediaArea.classList.remove('dragging');
    });

    // ── Navigation ──
    function navigate(delta) {
      vscode.postMessage({ command: 'navigate', delta: delta });
    }

    prevBtn.addEventListener('click', () => navigate(-1));
    nextBtn.addEventListener('click', () => navigate(1));

    // ── Keyboard shortcuts ──
    document.addEventListener('keydown', (e) => {
      switch (e.key) {
        case 'ArrowLeft':
          navigate(-1);
          break;
        case 'ArrowRight':
          navigate(1);
          break;
        case '-':
        case '_':
          zoomTo(scale / 1.25, mediaArea.clientWidth / 2, mediaArea.clientHeight / 2);
          break;
        case '+':
        case '=':
          zoomTo(scale * 1.25, mediaArea.clientWidth / 2, mediaArea.clientHeight / 2);
          break;
        case '0':
          fitToView();
          break;
        case '1':
          if (!hasMedia) { break; }
          isFitMode = false;
          scale = 1;
          centerMedia();
          break;
        case 'i':
          metadataBtn.click();
          break;
      }
    });

    // ── Zoom buttons ──
    document.getElementById('zoomOutBtn').addEventListener('click', () => {
      zoomTo(scale / 1.25, mediaArea.clientWidth / 2, mediaArea.clientHeight / 2);
    });
    document.getElementById('zoomInBtn').addEventListener('click', () => {
      zoomTo(scale * 1.25, mediaArea.clientWidth / 2, mediaArea.clientHeight / 2);
    });
    document.getElementById('zoomFitBtn').addEventListener('click', () => {
      fitToView();
    });
    document.getElementById('zoom100Btn').addEventListener('click', () => {
      if (!hasMedia) { return; }
      isFitMode = false;
      scale = 1;
      centerMedia();
    });

    // ── JSON card: open in editor ──
    const openInEditorBtn = document.getElementById('openInEditorBtn');
    if (openInEditorBtn) {
      openInEditorBtn.addEventListener('click', () => {
        vscode.postMessage({ command: 'openInEditor' });
      });
    }

    // ── Metadata toggle ──
    const metadataBtn = document.getElementById('metadataBtn');
    metadataBtn.addEventListener('click', () => {
      metadataBtn.classList.toggle('active');
      vscode.postMessage({ command: 'toggleMetadata' });
    });
    // Extension 側からの Info 状態同期（サイドバー表示に連動）
    window.addEventListener('message', (e) => {
      const msg = e.data;
      if (msg && msg.command === 'setMetadataActive') {
        metadataBtn.classList.toggle('active', !!msg.active);
      }
    });

    // ── Scroll on bottom bar for navigation ──
    document.querySelector('.bottom-bar').addEventListener('wheel', (e) => {
      e.preventDefault();
      if (e.deltaY < 0) {
        navigate(-1);
      } else if (e.deltaY > 0) {
        navigate(1);
      }
    }, { passive: false });
  </script>
</body>
</html>`;
  }

  /** JSON エントリ用のカード（#media は持たない） */
  private _getJsonCardHtml(escapedName: string): string {
    return `<div class="json-card">
        <div class="json-card-box">
          <div class="json-card-icon" aria-hidden="true">{ }</div>
          <div class="json-card-name">${escapedName}</div>
          <div class="json-card-label">JSON metadata &#8212; see the Metadata panel / sidebar</div>
          <button id="openInEditorBtn" type="button">Open in Editor</button>
        </div>
      </div>`;
  }

  private static _getResourceRoots(files: MediaFile[]): vscode.Uri[] {
    const dirs = new Set<string>();
    for (const f of files) {
      dirs.add(path.dirname(f.fullPath));
    }
    const roots = Array.from(dirs).map((d) => vscode.Uri.file(d));
    if (vscode.workspace.workspaceFolders) {
      for (const folder of vscode.workspace.workspaceFolders) {
        roots.push(folder.uri);
      }
    }
    return roots.length > 0 ? roots : [vscode.Uri.file('/')];
  }

  private _escapeHtml(text: string): string {
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  private _dispose(): void {
    PreviewPanel._instance = undefined;
    for (const d of this._disposables) {
      d.dispose();
    }
    this._disposables = [];
  }
}
