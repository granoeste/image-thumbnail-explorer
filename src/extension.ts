import * as vscode from 'vscode';
import * as path from 'path';
import { ThumbnailProvider } from './thumbnailProvider';
import { ThumbnailPanel } from './thumbnailPanel';
import { FolderTreeProvider, FolderItem } from './folderTreeProvider';
import { PreviewPanel } from './previewPanel';
import { MetadataViewProvider } from './metadataViewProvider';
import { isMediaFile } from './mediaUtils';

// Internal clipboard for cut/copy operations
let clipboardFile: { filePath: string; operation: 'cut' | 'copy' } | undefined;

// Undo stack for file operations
interface UndoEntry {
  type: 'copy' | 'move';
  srcPath: string;
  destPath: string;
}
const undoStack: UndoEntry[] = [];

export function activate(context: vscode.ExtensionContext) {
  const thumbnailProvider = new ThumbnailProvider(context.extensionUri);

  // Register webview for thumbnail grid
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(
      ThumbnailProvider.viewType,
      thumbnailProvider
    )
  );

  // Register metadata view (secondary sidebar)
  // サイドバー表示中はプレビューの Info（エディタ側メタデータパネル）をオフにする
  const metadataViewProvider = new MetadataViewProvider((visible) =>
    PreviewPanel.setMetadataSidebarVisible(visible)
  );
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(
      MetadataViewProvider.viewType,
      metadataViewProvider,
      { webviewOptions: { retainContextWhenHidden: false } }
    )
  );

  // Sync thumbnail selection + metadata view when preview navigates
  PreviewPanel.onDidNavigate((filePath) => {
    thumbnailProvider.selectFile(filePath);
    ThumbnailPanel.selectFile(filePath);
    metadataViewProvider.showFile(filePath);
  });

  // Metadata view follows images opened in regular editor tabs as well
  const syncMetadataWithActiveTab = () => {
    const input = vscode.window.tabGroups.activeTabGroup.activeTab?.input as { uri?: vscode.Uri } | undefined;
    const uri = input?.uri;
    if (uri && uri.scheme === 'file' && isMediaFile(path.extname(uri.fsPath))) {
      metadataViewProvider.showFile(uri.fsPath);
    }
  };
  context.subscriptions.push(
    vscode.window.tabGroups.onDidChangeTabGroups(syncMetadataWithActiveTab),
    vscode.window.tabGroups.onDidChangeTabs(syncMetadataWithActiveTab),
  );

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

  // Command: open preview from context menu
  context.subscriptions.push(
    vscode.commands.registerCommand('imageThumbnails.openPreview', (ctx: { filePath?: string }) => {
      const filePath = ctx?.filePath;
      if (!filePath) { return; }
      const files = thumbnailProvider.lastFiles;
      const index = files.findIndex((f) => f.fullPath === filePath);
      if (index >= 0) {
        PreviewPanel.show(context.extensionUri, files, index);
      }
    })
  );

  // Command: reveal current directory in OS file explorer
  context.subscriptions.push(
    vscode.commands.registerCommand('imageThumbnails.revealDirInExplorer', () => {
      const dir = thumbnailProvider.currentDir;
      if (dir) {
        vscode.commands.executeCommand('revealFileInOS', vscode.Uri.file(dir));
      }
    })
  );

  // Command: reveal file in OS file explorer
  context.subscriptions.push(
    vscode.commands.registerCommand('imageThumbnails.revealInExplorer', (ctx: { filePath?: string }) => {
      const filePath = ctx?.filePath;
      if (!filePath) { return; }
      vscode.commands.executeCommand('revealFileInOS', vscode.Uri.file(filePath));
    })
  );

  // Command: copy file path to clipboard
  context.subscriptions.push(
    vscode.commands.registerCommand('imageThumbnails.copyPath', (ctx: { filePath?: string }) => {
      const filePath = ctx?.filePath;
      if (!filePath) { return; }
      vscode.env.clipboard.writeText(filePath);
    })
  );

  // Command: cut file
  context.subscriptions.push(
    vscode.commands.registerCommand('imageThumbnails.cutFile', (ctx: { filePath?: string }) => {
      const filePath = ctx?.filePath;
      if (!filePath) { return; }
      clipboardFile = { filePath, operation: 'cut' };
    })
  );

  // Command: copy file
  context.subscriptions.push(
    vscode.commands.registerCommand('imageThumbnails.copyFile', (ctx: { filePath?: string }) => {
      const filePath = ctx?.filePath;
      if (!filePath) { return; }
      clipboardFile = { filePath, operation: 'copy' };
    })
  );

  // Command: paste file into current directory
  context.subscriptions.push(
    vscode.commands.registerCommand('imageThumbnails.pasteFile', async () => {
      if (!clipboardFile) {
        vscode.window.showInformationMessage('Nothing to paste.');
        return;
      }
      const targetDir = thumbnailProvider.currentDir;
      if (!targetDir) {
        vscode.window.showWarningMessage('No target folder selected.');
        return;
      }
      const srcUri = vscode.Uri.file(clipboardFile.filePath);
      const fileName = path.basename(clipboardFile.filePath);
      const destUri = vscode.Uri.file(path.join(targetDir, fileName));
      const isCut = clipboardFile.operation === 'cut';
      try {
        if (isCut) {
          await vscode.workspace.fs.rename(srcUri, destUri, { overwrite: false });
          undoStack.push({ type: 'move', srcPath: clipboardFile.filePath, destPath: destUri.fsPath });
          clipboardFile = undefined;
        } else {
          await vscode.workspace.fs.copy(srcUri, destUri, { overwrite: false });
          undoStack.push({ type: 'copy', srcPath: clipboardFile.filePath, destPath: destUri.fsPath });
        }
      } catch (err: any) {
        if (err?.code === 'FileExists' || err?.message?.includes('exists')) {
          const overwrite = await vscode.window.showWarningMessage(
            `"${fileName}" already exists. Overwrite?`,
            { modal: true },
            'Overwrite'
          );
          if (overwrite === 'Overwrite') {
            try {
              if (isCut) {
                await vscode.workspace.fs.rename(srcUri, destUri, { overwrite: true });
                undoStack.push({ type: 'move', srcPath: clipboardFile!.filePath, destPath: destUri.fsPath });
                clipboardFile = undefined;
              } else {
                await vscode.workspace.fs.copy(srcUri, destUri, { overwrite: true });
                undoStack.push({ type: 'copy', srcPath: clipboardFile!.filePath, destPath: destUri.fsPath });
              }
            } catch (innerErr: any) {
              vscode.window.showErrorMessage(`Failed to paste: ${innerErr.message}`);
            }
          }
        } else {
          vscode.window.showErrorMessage(`Failed to paste: ${err.message}`);
        }
      }
    })
  );

  // Command: delete file (move to trash)
  context.subscriptions.push(
    vscode.commands.registerCommand('imageThumbnails.deleteFile', async (ctx: { filePath?: string }) => {
      const filePath = ctx?.filePath;
      if (!filePath) { return; }
      const fileName = path.basename(filePath);
      const answer = await vscode.window.showWarningMessage(
        `Are you sure you want to delete "${fileName}"?`,
        { modal: true },
        'Delete'
      );
      if (answer === 'Delete') {
        try {
          await vscode.workspace.fs.delete(vscode.Uri.file(filePath), { useTrash: true });
        } catch (err: any) {
          vscode.window.showErrorMessage(`Failed to delete file: ${err.message}`);
        }
      }
    })
  );

  // Command: undo last file operation (paste)
  context.subscriptions.push(
    vscode.commands.registerCommand('imageThumbnails.undo', async () => {
      const entry = undoStack.pop();
      if (!entry) {
        vscode.window.showInformationMessage('Nothing to undo.');
        return;
      }
      try {
        if (entry.type === 'copy') {
          // Undo copy: delete the copied file
          await vscode.workspace.fs.delete(vscode.Uri.file(entry.destPath), { useTrash: true });
        } else {
          // Undo move: move it back
          await vscode.workspace.fs.rename(
            vscode.Uri.file(entry.destPath),
            vscode.Uri.file(entry.srcPath),
            { overwrite: false }
          );
        }
      } catch (err: any) {
        vscode.window.showErrorMessage(`Failed to undo: ${err.message}`);
      }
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
