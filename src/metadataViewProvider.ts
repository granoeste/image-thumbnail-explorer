import * as vscode from "vscode";
import * as path from "path";
import { MetadataPanel, MetadataInfo } from "./metadataPanel";
import { ComfyUIMetadata } from "./comfyuiParser";

/**
 * セカンダリサイドバー（右サイド）にメタデータを表示する WebviewView。
 * サムネイル選択 / プレビューのナビゲーション / アクティブタブの画像に追従する。
 */
export class MetadataViewProvider implements vscode.WebviewViewProvider {
  public static readonly viewType = "imageThumbnails.metadataView";

  private _view?: vscode.WebviewView;
  private _filePath?: string;
  private _currentComfyUI: { filePath: string; data: ComfyUIMetadata } | undefined;
  /** 非表示中にファイルが変わった場合、表示時に再描画する */
  private _dirty = false;
  /** 連続した showFile 呼び出しで古い結果が後から描画されるのを防ぐ */
  private _renderSeq = 0;

  /** @param _onVisibilityChange ビューの表示 / 非表示が変わったときに呼ばれる */
  constructor(private readonly _onVisibilityChange?: (visible: boolean) => void) {}

  public resolveWebviewView(webviewView: vscode.WebviewView): void {
    this._view = webviewView;
    webviewView.webview.options = { enableScripts: true };

    webviewView.webview.onDidReceiveMessage((msg) =>
      MetadataPanel.handleMessage(msg, this._currentComfyUI),
    );

    webviewView.onDidChangeVisibility(() => {
      this._onVisibilityChange?.(webviewView.visible);
      if (webviewView.visible && this._dirty) {
        this._render();
      }
    });

    webviewView.onDidDispose(() => {
      this._view = undefined;
      this._onVisibilityChange?.(false);
    });

    this._onVisibilityChange?.(webviewView.visible);

    this._render();
  }

  /** 表示対象のファイルを切り替える */
  public showFile(filePath: string): void {
    if (filePath === this._filePath && !this._dirty) {
      return;
    }
    this._filePath = filePath;
    this._dirty = true;
    if (this._view?.visible) {
      this._render();
    }
  }

  private async _render(): Promise<void> {
    const view = this._view;
    if (!view) {
      return;
    }
    this._dirty = false;
    const seq = ++this._renderSeq;
    const filePath = this._filePath;

    if (!filePath) {
      this._currentComfyUI = undefined;
      view.description = undefined;
      view.webview.html = this._adaptToSidebar(
        MetadataPanel.placeholderHtml("Select an image to show its metadata"),
      );
      return;
    }

    const info: MetadataInfo = await MetadataPanel.readMetadata(filePath);
    if (seq !== this._renderSeq || !this._view) {
      return;
    }
    this._currentComfyUI =
      info.kind === "comfyui" ? { filePath, data: info.data } : undefined;
    const { html } = MetadataPanel.buildHtml(filePath, info);
    view.description = path.basename(filePath);
    view.webview.html = this._adaptToSidebar(html);
  }

  /** エディタ用の HTML をサイドバー向けの背景・余白に調整する */
  private _adaptToSidebar(html: string): string {
    return html.replace(
      "</head>",
      `<style>
  body { background: var(--vscode-sideBar-background); padding: 8px 12px; }
</style>
</head>`,
    );
  }
}
