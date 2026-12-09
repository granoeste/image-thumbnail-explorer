import * as vscode from 'vscode';
import { scanDirectory, MediaFile } from './mediaUtils';
import { PreviewPanel } from './previewPanel';
import { generateThumbnailGridHtml } from './thumbnailHtml';
import { applySettingChange, getEnabledFileTypes } from './thumbnailSettings';

export class ThumbnailProvider implements vscode.WebviewViewProvider {
  public static readonly viewType = 'imageThumbnails.panel';

  private _view?: vscode.WebviewView;
  private _currentDir?: string;
  private _lastFiles: MediaFile[] = [];

  constructor(private readonly _extensionUri: vscode.Uri) {}

  public get currentDir(): string | undefined {
    return this._currentDir;
  }

  public get lastFiles(): MediaFile[] {
    return this._lastFiles;
  }

  resolveWebviewView(
    webviewView: vscode.WebviewView,
    _context: vscode.WebviewViewResolveContext,
    _token: vscode.CancellationToken
  ): void {
    this._view = webviewView;

    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: this._getResourceRoots(),
    };

    webviewView.webview.onDidReceiveMessage((message) => {
      if (message.command === 'openFile') {
        this._openPreview(message.filePath);
      } else if (message.command === 'changeSetting') {
        applySettingChange(message.key, message.value);
      } else if (message.command === 'cutFile') {
        vscode.commands.executeCommand('imageThumbnails.cutFile', { filePath: message.filePath });
      } else if (message.command === 'copyFile') {
        vscode.commands.executeCommand('imageThumbnails.copyFile', { filePath: message.filePath });
      } else if (message.command === 'pasteFile') {
        vscode.commands.executeCommand('imageThumbnails.pasteFile');
      } else if (message.command === 'deleteFile') {
        vscode.commands.executeCommand('imageThumbnails.deleteFile', { filePath: message.filePath });
      } else if (message.command === 'undo') {
        vscode.commands.executeCommand('imageThumbnails.undo');
      }
    });

    // Show workspace root on initial load
    if (this._currentDir) {
      this.showDirectory(this._currentDir);
    } else if (vscode.workspace.workspaceFolders?.[0]) {
      this.showDirectory(vscode.workspace.workspaceFolders[0].uri.fsPath);
    } else {
      this._updateHtml([]);
    }
  }

  async showDirectory(dirPath: string): Promise<void> {
    this._currentDir = dirPath;
    if (this._view) {
      this._view.webview.options = {
        enableScripts: true,
        localResourceRoots: this._getResourceRoots(),
      };
    }
    const files = await scanDirectory(dirPath, getEnabledFileTypes());
    this._lastFiles = files;
    this._updateHtml(files);
  }

  async refresh(): Promise<void> {
    if (this._currentDir) {
      await this.showDirectory(this._currentDir);
    }
  }

  private _updateHtml(files: MediaFile[]): void {
    if (!this._view) {
      return;
    }
    this._view.webview.html = generateThumbnailGridHtml(
      this._view.webview,
      files,
      this._currentDir
    );
  }

  /** Highlight the given file in the thumbnail grid */
  public selectFile(filePath: string): void {
    if (this._view) {
      this._view.webview.postMessage({ command: 'selectFile', filePath });
    }
  }

  private _openPreview(filePath: string): void {
    const index = this._lastFiles.findIndex((f) => f.fullPath === filePath);
    if (index >= 0) {
      PreviewPanel.show(this._extensionUri, this._lastFiles, index);
    }
  }

  private _getResourceRoots(): vscode.Uri[] {
    const roots: vscode.Uri[] = [];
    if (this._currentDir) {
      roots.push(vscode.Uri.file(this._currentDir));
    }
    if (vscode.workspace.workspaceFolders) {
      for (const folder of vscode.workspace.workspaceFolders) {
        roots.push(folder.uri);
      }
    }
    return roots.length > 0 ? roots : [vscode.Uri.file('/')];
  }
}
