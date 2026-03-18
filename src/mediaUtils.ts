import * as fs from 'fs';
import * as path from 'path';

const IMAGE_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.svg',
]);

const VIDEO_EXTENSIONS = new Set([
  '.mp4', '.webm',
]);

export type MediaType = 'image' | 'video';

export interface MediaFile {
  name: string;
  fullPath: string;
  type: MediaType;
}

export function isMediaFile(ext: string): boolean {
  const lower = ext.toLowerCase();
  return IMAGE_EXTENSIONS.has(lower) || VIDEO_EXTENSIONS.has(lower);
}

export function getMediaType(ext: string): MediaType {
  return VIDEO_EXTENSIONS.has(ext.toLowerCase()) ? 'video' : 'image';
}

export async function scanDirectory(dirPath: string): Promise<MediaFile[]> {
  try {
    const entries = await fs.promises.readdir(dirPath, { withFileTypes: true });
    const mediaFiles: MediaFile[] = [];

    for (const entry of entries) {
      if (!entry.isFile()) {
        continue;
      }
      const ext = path.extname(entry.name).toLowerCase();
      if (isMediaFile(ext)) {
        mediaFiles.push({
          name: entry.name,
          fullPath: path.join(dirPath, entry.name),
          type: getMediaType(ext),
        });
      }
    }

    mediaFiles.sort((a, b) => a.name.localeCompare(b.name));
    return mediaFiles;
  } catch {
    return [];
  }
}
