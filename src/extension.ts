import * as vscode from 'vscode';
import * as path from 'path';
import { ThumbnailProvider } from './thumbnailProvider';
import { ThumbnailPanel } from './thumbnailPanel';
import { FolderTreeProvider, FolderItem } from './folderTreeProvider';
import { PreviewPanel } from './previewPanel';

export function activate(context: vscode.ExtensionContext) {
  const thumbnailProvider = new ThumbnailProvider(context.extensionUri);

  // Register webview for thumbnail grid
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(
      ThumbnailProvider.viewType,
      thumbnailProvider
    )
  );

  // Sync thumbnail selection when preview navigates
  PreviewPanel.onDidNavigate((filePath) => {
    thumbnailProvider.selectFile(filePath);
    ThumbnailPanel.selectFile(filePath);
  });

  // Register folder tree with callback to update thumbnails
  const folderTreeProvider = new FolderTreeProvider((dirPath) => {
    thumbnailProvider.showDirectory(dirPath);
    if (ThumbnailPanel.isActive) {
      ThumbnailPanel.showDirectory(context.extensionUri, dirPath);
    }
  });

  const treeView = vscode.window.createTreeView('imageThumbnails.folders', {
    treeDataProvider: folderTreeProvider,
    showCollapseAll: true,
  });
  context.subscriptions.push(treeView);

  // Command: tree item clicked -> show thumbnails + expand subtree
  context.subscriptions.push(
    vscode.commands.registerCommand('imageThumbnails.treeSelectFolder', (item: FolderItem) => {
      folderTreeProvider.selectFolder(item.fullPath);
      treeView.reveal(item, { expand: true });
    })
  );

  // Command: show thumbnails for a specific folder (right-click context menu)
  context.subscriptions.push(
    vscode.commands.registerCommand('imageThumbnails.showFolder', (uri?: vscode.Uri) => {
      if (uri) {
        const stat = require('fs').statSync(uri.fsPath);
        const dir = stat.isDirectory() ? uri.fsPath : path.dirname(uri.fsPath);
        thumbnailProvider.showDirectory(dir);
        if (ThumbnailPanel.isActive) {
          ThumbnailPanel.showDirectory(context.extensionUri, dir);
        }
      }
    })
  );

  // Command: open thumbnail grid in editor pane
  context.subscriptions.push(
    vscode.commands.registerCommand('imageThumbnails.openInEditor', () => {
      const files = thumbnailProvider.lastFiles;
      const dir = thumbnailProvider.currentDir;
      if (dir) {
        ThumbnailPanel.show(context.extensionUri, files, dir);
      } else if (vscode.workspace.workspaceFolders?.[0]) {
        ThumbnailPanel.showDirectory(context.extensionUri, vscode.workspace.workspaceFolders[0].uri.fsPath);
      }
    })
  );

  // Command: refresh
  context.subscriptions.push(
    vscode.commands.registerCommand('imageThumbnails.refresh', () => {
      folderTreeProvider.refresh();
      thumbnailProvider.refresh();
      ThumbnailPanel.refresh(context.extensionUri);
    })
  );

  // Re-render grids when thumbnail settings change
  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration('imageThumbnails.thumbnailSize') ||
          e.affectsConfiguration('imageThumbnails.thumbnailFit')) {
        thumbnailProvider.refresh();
        ThumbnailPanel.refresh(context.extensionUri);
      }
    })
  );

  // Watch for file changes to auto-refresh
  if (vscode.workspace.workspaceFolders) {
    const watcher = vscode.workspace.createFileSystemWatcher('**/*.{png,jpg,jpeg,gif,webp,bmp,svg,mp4,webm}');
    watcher.onDidCreate(() => {
      folderTreeProvider.refresh();
      thumbnailProvider.refresh();
      ThumbnailPanel.refresh(context.extensionUri);
    });
    watcher.onDidDelete(() => {
      folderTreeProvider.refresh();
      thumbnailProvider.refresh();
      ThumbnailPanel.refresh(context.extensionUri);
    });
    context.subscriptions.push(watcher);
  }
}

export function deactivate() {}
