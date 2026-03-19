import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import { isMediaFile } from './mediaUtils';

export class FolderTreeProvider implements vscode.TreeDataProvider<FolderItem> {
  private _onDidChangeTreeData = new vscode.EventEmitter<FolderItem | undefined>();
  readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

  private _rootPath: string | undefined;
  private _onFolderSelected: (dirPath: string) => void;

  constructor(onFolderSelected: (dirPath: string) => void) {
    this._onFolderSelected = onFolderSelected;
    if (vscode.workspace.workspaceFolders?.[0]) {
      this._rootPath = vscode.workspace.workspaceFolders[0].uri.fsPath;
    }
  }

  refresh(): void {
    this._onDidChangeTreeData.fire(undefined);
  }

  setRoot(rootPath: string): void {
    this._rootPath = rootPath;
    this._onDidChangeTreeData.fire(undefined);
  }

  selectFolder(dirPath: string): void {
    this._onFolderSelected(dirPath);
  }

  getTreeItem(element: FolderItem): vscode.TreeItem {
    return element;
  }

  getParent(element: FolderItem): FolderItem | undefined {
    if (!this._rootPath) {
      return undefined;
    }
    const parentPath = path.dirname(element.fullPath);
    if (parentPath === this._rootPath || parentPath === element.fullPath) {
      return undefined;
    }
    return new FolderItem(
      path.basename(parentPath),
      parentPath,
      vscode.TreeItemCollapsibleState.Collapsed
    );
  }

  async getChildren(element?: FolderItem): Promise<FolderItem[]> {
    if (!this._rootPath) {
      return [];
    }

    // Top level: show workspace root as first item, then its subdirectories
    if (!element) {
      const rootItem = new FolderItem(
        path.basename(this._rootPath),
        this._rootPath,
        vscode.TreeItemCollapsibleState.None
      );
      rootItem.iconPath = new vscode.ThemeIcon('root-folder');
      const children = await this._getSubfolders(this._rootPath);
      return [rootItem, ...children];
    }

    return this._getSubfolders(element.fullPath);
  }

  private async _getSubfolders(dirPath: string): Promise<FolderItem[]> {
    try {
      const entries = await fs.promises.readdir(dirPath, { withFileTypes: true });
      const items: FolderItem[] = [];

      for (const entry of entries) {
        if (entry.name.startsWith('.')) {
          continue;
        }
        const fullPath = path.join(dirPath, entry.name);

        if (entry.isDirectory()) {
          const hasMedia = await this._containsMedia(fullPath);
          if (hasMedia) {
            items.push(new FolderItem(
              entry.name,
              fullPath,
              vscode.TreeItemCollapsibleState.Collapsed
            ));
          }
        }
      }

      items.sort((a, b) => a.label!.toString().localeCompare(b.label!.toString()));
      return items;
    } catch {
      return [];
    }
  }

  private async _containsMedia(dirPath: string): Promise<boolean> {
    try {
      const entries = await fs.promises.readdir(dirPath, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isFile() && isMediaFile(path.extname(entry.name))) {
          return true;
        }
        if (entry.isDirectory() && !entry.name.startsWith('.')) {
          return true; // assume subdirs might have media
        }
      }
      return false;
    } catch {
      return false;
    }
  }
}

export class FolderItem extends vscode.TreeItem {
  constructor(
    public readonly name: string,
    public readonly fullPath: string,
    public readonly collapsibleState: vscode.TreeItemCollapsibleState
  ) {
    super(name, collapsibleState);
    this.tooltip = fullPath;
    this.iconPath = new vscode.ThemeIcon('folder');
    this.contextValue = 'folder';
    this.command = {
      command: 'imageThumbnails.treeSelectFolder',
      title: 'Show Thumbnails',
      arguments: [this],
    };
  }
}
