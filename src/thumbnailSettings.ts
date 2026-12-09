import * as vscode from 'vscode';
import { DEFAULT_FILE_TYPES, MediaType, sanitizeFileTypes } from './mediaUtils';

const CONFIG_SECTION = 'imageThumbnails';

/** webview の changeSetting で変更を許可する設定キー */
const STRING_SETTING_KEYS = new Set(['thumbnailSize', 'thumbnailFit']);
const FILE_TYPES_KEY = 'fileTypes';

/** 設定 `imageThumbnails.fileTypes` を読み取る（不正値はデフォルト） */
export function getEnabledFileTypes(): MediaType[] {
  const raw = vscode.workspace.getConfiguration(CONFIG_SECTION).get<unknown>(FILE_TYPES_KEY);
  return sanitizeFileTypes(raw) ?? [...DEFAULT_FILE_TYPES];
}

/**
 * webview から届いた changeSetting メッセージを検証して Global 設定に書き込む。
 * 未知のキーや不正な値は無視する。
 */
export function applySettingChange(key: unknown, value: unknown): void {
  let validated: unknown;
  if (key === FILE_TYPES_KEY) {
    validated = sanitizeFileTypes(value);
  } else if (typeof key === 'string' && STRING_SETTING_KEYS.has(key) && typeof value === 'string') {
    validated = value;
  }
  if (typeof key !== 'string' || validated === undefined) {
    return;
  }
  vscode.workspace.getConfiguration(CONFIG_SECTION)
    .update(key, validated, vscode.ConfigurationTarget.Global)
    .then(undefined, (err: unknown) => {
      const message = err instanceof Error ? err.message : String(err);
      vscode.window.showErrorMessage(`Failed to update setting "${key}": ${message}`);
    });
}
