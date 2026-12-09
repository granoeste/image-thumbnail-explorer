import * as fs from 'fs';
import * as path from 'path';

const IMAGE_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.svg',
]);

const VIDEO_EXTENSIONS = new Set([
  '.mp4', '.webm',
]);

const JSON_EXTENSION = '.json';

/** JSON の兄弟サムネイル探索で使う拡張子の優先順（画像 → 動画） */
const SIBLING_IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp'];
const SIBLING_VIDEO_EXTENSIONS = ['.mp4', '.webm'];

/** `0100.workflow.json` / `0100.api.json` の末尾サフィックス */
const JSON_SUFFIX_PATTERN = /\.(workflow|api)$/i;

export type MediaType = 'image' | 'video' | 'json';

/** フィルタの表示順（canonical order） */
export const ALL_FILE_TYPES: readonly MediaType[] = ['image', 'video', 'json'];
export const DEFAULT_FILE_TYPES: readonly MediaType[] = ['image', 'video'];

export interface MediaFile {
  name: string;
  fullPath: string;
  type: MediaType;
  /** JSON の場合: 同名の画像 / 動画（グリッドのサムネイル表示用） */
  thumbnailPath?: string;
  thumbnailType?: 'image' | 'video';
}

/** 画像 / 動画かどうか（JSON は含まない。アクティブタブ同期などで使用） */
export function isMediaFile(ext: string): boolean {
  const lower = ext.toLowerCase();
  return IMAGE_EXTENSIONS.has(lower) || VIDEO_EXTENSIONS.has(lower);
}

export function getMediaType(ext: string): 'image' | 'video' {
  return VIDEO_EXTENSIONS.has(ext.toLowerCase()) ? 'video' : 'image';
}

/** 拡張子からグリッドに表示するファイル種別を判定（対象外は undefined） */
export function getFileType(ext: string): MediaType | undefined {
  const lower = ext.toLowerCase();
  if (IMAGE_EXTENSIONS.has(lower)) { return 'image'; }
  if (VIDEO_EXTENSIONS.has(lower)) { return 'video'; }
  if (lower === JSON_EXTENSION) { return 'json'; }
  return undefined;
}

function isFileType(value: unknown): value is MediaType {
  return typeof value === 'string' && (ALL_FILE_TYPES as readonly string[]).includes(value);
}

/**
 * 外部入力（設定値 / webview メッセージ）をファイル種別の配列として検証する。
 * 配列でない・未知の値を含む・空の場合は undefined。重複は除き canonical order で返す。
 */
export function sanitizeFileTypes(value: unknown): MediaType[] | undefined {
  if (!Array.isArray(value) || value.length === 0 || !value.every(isFileType)) {
    return undefined;
  }
  return ALL_FILE_TYPES.filter((t) => value.includes(t));
}

/** JSON ファイル名から兄弟メディアを探す候補ベース名（例: `0100.workflow.json` → [`0100.workflow`, `0100`]） */
export function getJsonBaseNames(jsonName: string): string[] {
  const base = jsonName.replace(/\.json$/i, '');
  const stripped = base.replace(JSON_SUFFIX_PATTERN, '');
  return stripped !== base && stripped.length > 0 ? [base, stripped] : [base];
}

/**
 * 同じディレクトリのファイル名一覧から JSON に対応する画像 / 動画を探す。
 * 画像 (png > jpg > jpeg > webp > gif > bmp) を優先し、次に動画。大文字小文字は区別しない。
 */
export function findSiblingThumbnail(
  jsonName: string,
  fileNames: readonly string[]
): { name: string; type: 'image' | 'video' } | undefined {
  const byLower = new Map(fileNames.map((n) => [n.toLowerCase(), n] as const));
  const candidates = [
    ...SIBLING_IMAGE_EXTENSIONS.map((ext) => ({ ext, type: 'image' as const })),
    ...SIBLING_VIDEO_EXTENSIONS.map((ext) => ({ ext, type: 'video' as const })),
  ];
  for (const base of getJsonBaseNames(jsonName)) {
    for (const { ext, type } of candidates) {
      const name = byLower.get((base + ext).toLowerCase());
      if (name) {
        return { name, type };
      }
    }
  }
  return undefined;
}

function toMediaFile(
  dirPath: string,
  name: string,
  type: MediaType,
  allNames: readonly string[]
): MediaFile {
  const fullPath = path.join(dirPath, name);
  if (type !== 'json') {
    return { name, fullPath, type };
  }
  const sibling = findSiblingThumbnail(name, allNames);
  return sibling
    ? { name, fullPath, type, thumbnailPath: path.join(dirPath, sibling.name), thumbnailType: sibling.type }
    : { name, fullPath, type };
}

/**
 * ディレクトリ直下のファイルのうち、`types` に含まれる種別のものを名前順で返す。
 * 読み取りエラー時は空配列。
 */
export async function scanDirectory(
  dirPath: string,
  types: readonly MediaType[] = DEFAULT_FILE_TYPES
): Promise<MediaFile[]> {
  try {
    const entries = await fs.promises.readdir(dirPath, { withFileTypes: true });
    // 兄弟サムネイル探索はフィルタに関係なく全ファイルを対象にする
    const allNames = entries.filter((e) => e.isFile()).map((e) => e.name);

    return allNames
      .map((name) => ({ name, type: getFileType(path.extname(name)) }))
      .filter((e): e is { name: string; type: MediaType } => e.type !== undefined && types.includes(e.type))
      .map((e) => toMediaFile(dirPath, e.name, e.type, allNames))
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    return [];
  }
}
