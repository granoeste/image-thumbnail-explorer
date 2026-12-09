# Image Thumbnail Explorer

A VS Code extension that displays image and video thumbnails in a grid layout within the Explorer sidebar, with a full-featured preview panel and metadata viewer (PNG, JPEG, MP4 and exported JSON).

## Features

- **Thumbnail Grid** — Browse images and videos as a responsive thumbnail grid in the sidebar or editor area
- **File Type Filter** — Click the filter icon in the grid toolbar and check **Image / Video / JSON** (the icon is highlighted while some types are hidden); JSON files (exported ComfyUI workflows / API prompts, SD export JSON) can be listed alongside their images
- **Folder Tree Navigation** — Automatically detects folders containing media files and displays them as a navigable tree
- **Preview Panel** — Custom image/video preview with zoom, pan, and keyboard navigation
- **Metadata Panel** — View Stable Diffusion (A1111), ComfyUI, and EXIF metadata alongside your preview
- **Sidebar Metadata View** — Show metadata in the Secondary Side Bar (right side) so the preview keeps the full editor area
- **ComfyUI Workflow Export** — Save the workflow (UI format) or API prompt as JSON, and inspect every node in the graph
- **Keyboard Shortcuts** — Navigate, zoom, and control the preview entirely from the keyboard
- **Theme Integration** — Seamlessly adapts to your VS Code color theme

## Screenshots

![Screenshots](screenshots.jpg)

## Installation

### From VSIX

1. Download the `.vsix` file from the [Releases](../../releases) page.
2. In VS Code, open the Command Palette (`Ctrl+Shift+P`) and run **Extensions: Install from VSIX...**.
3. Select the downloaded `.vsix` file.

### From Source

```bash
git clone https://github.com/granoeste/image-thumbnail-explorer.git
cd image-thumbnail-explorer
npm install
npm run compile
npx vsce package
```

Then install the generated `.vsix` file as described above.

## Usage

1. Open a workspace containing image or video files.
2. Click the **Thumbnails** icon in the Activity Bar (left sidebar).
3. Select a folder from the **Folders** tree to display its thumbnails.
4. Click a thumbnail to open the **Preview Panel** with full zoom/pan support.
5. Metadata (if available) is automatically displayed in an adjacent panel.
6. To keep the preview full-width, open the **Image Metadata** view in the Secondary Side Bar (**View → Appearance → Secondary Side Bar**). While it is visible, the adjacent metadata panel is turned off automatically.
7. To list exported JSON files as well, click the filter icon in the grid toolbar and check **JSON** (see [File Type Filter](#file-type-filter)).

You can also right-click any folder in the Explorer and select **Show Thumbnails for This Folder**.

## Configuration

| Setting | Options | Default | Description |
|---------|---------|---------|-------------|
| `imageThumbnails.thumbnailSize` | `small` (80px), `medium` (120px), `large` (180px) | `medium` | Size of thumbnail images in the panel |
| `imageThumbnails.thumbnailFit` | `crop`, `fitHeight`, `fitWidth`, `fitCenter` | `crop` | How thumbnails are fitted in the panel |
| `imageThumbnails.fileTypes` | any of `image`, `video`, `json` | `["image", "video"]` | File types listed in the grid (also changed from the filter icon in the grid toolbar) |

**Fit mode details:**

| Mode | Behavior |
|------|----------|
| `crop` | Crop to square (cover) |
| `fitHeight` | Fixed height, width adjusts to aspect ratio |
| `fitWidth` | Fixed width, height adjusts to aspect ratio |
| `fitCenter` | Fit inside square with letterbox/pillarbox |

## Commands

| Command | Description | Access |
|---------|-------------|--------|
| Show Thumbnails for This Folder | Display thumbnails for the selected folder | Explorer context menu |
| Refresh Thumbnails | Manually refresh the thumbnail grid | Toolbar button |
| Open Thumbnails in Editor | Open the thumbnail grid in the editor area | Toolbar button |

## Thumbnail Context Menu

Right-click on a thumbnail to access file operations:

| Menu Item | Shortcut | Description |
|-----------|----------|-------------|
| Open Preview | | Open the image/video in the preview panel |
| Reveal in File Explorer | | Show the file in the OS file explorer |
| Cut | `Ctrl+X` | Cut the file for moving |
| Copy | `Ctrl+C` | Copy the file |
| Copy Path | | Copy the file path to clipboard |
| Delete File | `Delete` | Move the file to trash |

Right-click on the grid background:

| Menu Item | Shortcut | Description |
|-----------|----------|-------------|
| Open Directory in File Explorer | | Open the current folder in the OS file explorer |
| Paste | `Ctrl+V` | Paste a cut/copied file into the current folder |
| Undo | `Ctrl+Z` | Undo the last paste operation |

## Supported Formats

### Images

PNG, JPG, JPEG, GIF, WebP, BMP, SVG

### Videos

MP4, WebM

Videos display with a "VIDEO" badge overlay and play with controls in the preview panel.

### JSON

Exported ComfyUI workflows / API prompts and SD export JSON. Listed only when **JSON** is checked in the file type filter (hidden by default), with a "JSON" badge on the tile.

## File Type Filter

Click the filter icon in the grid toolbar to open a drop-down and check the file types to list (**Image / Video / JSON**).

- The change is applied immediately and saved to `imageThumbnails.fileTypes`; the drop-down stays open so several types can be changed in a row
- At least one type must stay checked
- The icon is outlined and dimmed when all types are shown, and filled and highlighted while some types are hidden. Hover it to see which types are shown
- Close the drop-down by clicking outside it or pressing `Esc`

## Metadata Support

The extension automatically reads and displays metadata from supported file formats.

| Format | Source | Content |
|--------|--------|---------|
| **Stable Diffusion (A1111)** | PNG `tEXt` chunk (`parameters`) | Positive/Negative prompts, generation settings |
| **ComfyUI** | PNG `tEXt` chunk (`prompt` / `workflow`) | Node graph prompts, settings, workflow nodes, raw JSON, JSON export |
| **ComfyUI (video)** | MP4 `comment` tag (`{"prompt", "workflow"}`, written by e.g. VideoHelperSuite) | Same as ComfyUI, plus video info (resolution, duration, frame rate, frames, codec) |
| **Video** | MP4 `moov` atom | Video info and metadata tags (encoder, title, etc.) |
| **EXIF** | JPEG APP1 segment | Camera, shooting, image, GPS, and other tags |
| **ComfyUI (JSON)** | API prompt (`*.api.json`), UI workflow (`*.workflow.json`, converted to an API prompt for analysis), `{"prompt", "workflow"}` | Same as ComfyUI. A converted workflow is an estimate, so it is not shown or exported as an API prompt |
| **SD export (JSON)** | `{tool, positive, negative, parameter, raw}` | Badge shows the generating tool (`A1111 webUI`, `ComfyUI`, …), prompts, settings, raw |

JSON tiles in the grid use the same-named image or video as their thumbnail (e.g. `0100.workflow.json` → `0100.png`). Clicking one shows a card in the preview panel (with **Open in Editor**) and its metadata in the metadata panel / sidebar. The sidebar also follows JSON files opened in editor tabs, but only when they contain generation metadata.

All prompt and settings fields include **Copy** buttons for quick clipboard access.

For ComfyUI images and MP4 videos, the **Export** buttons save the UI-format workflow (`.workflow.json`) or the API-format prompt (`.api.json`). Both can be loaded into ComfyUI by drag & drop.

## Keyboard Shortcuts (Thumbnail Grid)

| Key | Action |
|-----|--------|
| `Ctrl+X` | Cut selected file |
| `Ctrl+C` | Copy selected file |
| `Ctrl+V` | Paste file into current folder |
| `Ctrl+Z` | Undo last paste operation |
| `Delete` | Delete selected file (move to trash) |

## Keyboard Shortcuts (Preview Panel)

| Key | Action |
|-----|--------|
| `Left Arrow` / `Right Arrow` | Navigate to previous/next file |
| `0` | Fit image to panel |
| `1` | Show image at actual size (1:1) |
| `-` | Zoom out |
| `+` | Zoom in |
| `i` | Toggle metadata panel |
| `Ctrl + Scroll` | Zoom at cursor position |
| Mouse Drag | Pan the image |

## License

MIT
