import * as vscode from 'vscode';
import { scanDirectory, MediaFile } from './mediaUtils';
import { generateThumbnailGridHtml } from './thumbnailHtml';
import { PreviewPanel } from './previewPanel';
import { applySettingChange, getEnabledFileTypes } from './thumbnailSettings';

export class ThumbnailPanel {
  private static _instance: ThumbnailPanel | undefined;
  private readonly _panel: vscode.WebviewPanel;
  private _files: MediaFile[] = [];
  private _currentDir: string | undefined;
  private _disposables: vscode.Disposable[] = [];

  public static show(
    extensionUri: vscode.Uri,
    files: MediaFile[],
    currentDir: string | undefined
  ): ThumbnailPanel {
    if (ThumbnailPanel._instance) {
      ThumbnailPanel._instance._files = files;
      ThumbnailPanel._instance._currentDir = currentDir;
      ThumbnailPanel._instance._panel.reveal(vscode.ViewColumn.One);
      ThumbnailPanel._instance._update();
      return ThumbnailPanel._instance;
    }

    const panel = vscode.window.createWebviewPanel(
      'imageThumbnails.grid',
      'Thumbnails',
      vscode.ViewColumn.One,
      {
        enableScripts: true,
        localResourceRoots: ThumbnailPanel._getResourceRoots(files),
        retainContextWhenHidden: true,
      }
    );

    const instance = new ThumbnailPanel(panel, extensionUri, files, currentDir);
    ThumbnailPanel._instance = instance;
    return instance;
  }

  public static async showDirectory(extensionUri: vscode.Uri, dirPath: string): Promise<void> {
    const files = await scanDirectory(dirPath, getEnabledFileTypes());
    if (ThumbnailPanel._instance) {
      ThumbnailPanel._instance._currentDir = dirPath;
      ThumbnailPanel._instance._files = files;
      ThumbnailPanel._instance._panel.webview.options = {
        enableScripts: true,
        localResourceRoots: ThumbnailPanel._getResourceRoots(files),
      };
      ThumbnailPanel._instance._update();
    } else {
      ThumbnailPanel.show(extensionUri, files, dirPath);
    }
  }

  public static async refresh(extensionUri: vscode.Uri): Promise<void> {
    if (ThumbnailPanel._instance?._currentDir) {
      await ThumbnailPanel.showDirectory(extensionUri, ThumbnailPanel._instance._currentDir);
    }
  }

  public static selectFile(filePath: string): void {
    if (ThumbnailPanel._instance) {
      ThumbnailPanel._instance._panel.webview.postMessage({ command: 'selectFile', filePath });
    }
  }

  public static get isActive(): boolean {
    return ThumbnailPanel._instance !== undefined;
  }

  private constructor(
    panel: vscode.WebviewPanel,
    private readonly _extensionUri: vscode.Uri,
    files: MediaFile[],
    currentDir: string | undefined
  ) {
    this._panel = panel;
    this._files = files;
    this._currentDir = currentDir;

    this._panel.onDidDispose(() => this._dispose(), null, this._disposables);

    this._panel.webview.onDidReceiveMessage(
      (msg) => {
        if (msg.command === 'openFile') {
          this._openPreview(msg.filePath);
        } else if (msg.command === 'changeSetting') {
          applySettingChange(msg.key, msg.value);
        } else if (msg.command === 'cutFile') {
          vscode.commands.executeCommand('imageThumbnails.cutFile', { filePath: msg.filePath });
        } else if (msg.command === 'copyFile') {
          vscode.commands.executeCommand('imageThumbnails.copyFile', { filePath: msg.filePath });
        } else if (msg.command === 'pasteFile') {
          vscode.commands.executeCommand('imageThumbnails.pasteFile');
        } else if (msg.command === 'deleteFile') {
          vscode.commands.executeCommand('imageThumbnails.deleteFile', { filePath: msg.filePath });
        } else if (msg.command === 'undo') {
          vscode.commands.executeCommand('imageThumbnails.undo');
        }
      },
      null,
      this._disposables
    );

    this._update();
  }

  private _openPreview(filePath: string): void {
    const index = this._files.findIndex((f) => f.fullPath === filePath);
    if (index >= 0) {
      PreviewPanel.show(this._extensionUri, this._files, index, vscode.ViewColumn.Two);
    }
  }

  private _update(): void {
    this._panel.webview.html = generateThumbnailGridHtml(
      this._panel.webview,
      this._files,
      this._currentDir
    );
  }

  private static _getResourceRoots(files: MediaFile[]): vscode.Uri[] {
    const dirs = new Set<string>();
    for (const f of files) {
      const dir = require('path').dirname(f.fullPath);
      dirs.add(dir);
    }
    const roots = Array.from(dirs).map((d) => vscode.Uri.file(d));
    if (vscode.workspace.workspaceFolders) {
      for (const folder of vscode.workspace.workspaceFolders) {
        roots.push(folder.uri);
      }
    }
    return roots.length > 0 ? roots : [vscode.Uri.file('/')];
  }

  private _dispose(): void {
    ThumbnailPanel._instance = undefined;
    for (const d of this._disposables) {
      d.dispose();
    }
    this._disposables = [];
  }
}
