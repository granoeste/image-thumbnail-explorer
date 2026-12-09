# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.3.0] - 2026-12-09

### Added

- MP4 metadata: ComfyUI `prompt` / `workflow` stored in the MP4 `comment` tag are shown in the metadata panel / sidebar (ComfyUI view with JSON export), together with a video info table (resolution, duration, frame rate, frames, codec)
- MP4 files without ComfyUI metadata show the video info and metadata tags
- JSON metadata: ComfyUI API prompt / UI workflow (converted to an API prompt for analysis) / `{prompt, workflow}` JSON and SD export JSON (`{tool, positive, negative, parameter, raw}`, badge shows the tool name) in the metadata panel / sidebar
- File type filter (filter icon in the grid toolbar opens a drop-down with **Image / Video / JSON** check boxes, setting `imageThumbnails.fileTypes`, JSON hidden by default). The icon is highlighted while some types are hidden. JSON tiles use the same-named image / video as their thumbnail; the preview panel shows a card with **Open in Editor** for JSON
- The sidebar metadata view follows JSON files opened in editor tabs when they contain generation metadata
- `npm test` (Node.js built-in test runner) with tests for the MP4 and JSON readers

### Changed

- File creation / deletion bursts are debounced before the folder tree and grid rescan; JSON changes are ignored unless JSON is shown in the grid

### Fixed

- Local and development files (`.claude/`, `.opencode/`, `.DS_Store`, `tasks/`, `.ruff_cache/`, compiled tests) are excluded from the packaged `.vsix`

## [1.2.0] - 2026-11-27

### Added

- **Metadata view in the Secondary Side Bar** ("Image Metadata") that follows the previewed image and images opened in regular editor tabs
- While the sidebar metadata view is visible, the preview's **Info** (editor-side metadata panel) is turned off automatically and restored when the view is hidden; toggling Info manually always takes precedence
- ComfyUI workflow export: save the UI-format `workflow` or API-format `prompt` as JSON from the metadata panel
- ComfyUI node graph analysis: "Workflow Nodes" section listing every node in dependency order with its parameters and input links
- PNGs that contain only a ComfyUI `workflow` (no API `prompt`) are now recognized as ComfyUI images

### Changed

- ComfyUI prompt extraction follows linked nodes: primitive / string nodes, switch nodes (only the active branch), `StringReplace` / `StringConcatenate`, and pass-through nodes such as `PreviewAny`
- ComfyUI prompt extraction supports encoders other than `CLIPTextEncode` (e.g. `CLIPTextEncodeSDXL`, `MiniMaxH3ImageConditioning`), `ControlNetApplyAdvanced` positive/negative outputs, and `SamplerCustomAdvanced` with `CFGGuider` / `BasicGuider`
- ComfyUI image size is read from any `Empty*Latent*` node (values linked from primitive nodes included), falling back to the PNG's own dimensions (e.g. image-edit workflows)

### Fixed

- Large ComfyUI `workflow` chunks beyond the first 64KB were dropped when the `prompt` chunk fit within it
- Positive prompt was empty for workflows whose prompt reaches the sampler through intermediate nodes

## [1.1.0] - 2026-03-19

### Added

- Thumbnail context menu with Open Preview, Reveal in File Explorer, Cut, Copy, Copy Path, and Delete
- Grid background context menu with Paste, Undo, and Open Directory in File Explorer
- File operations: Cut (`Ctrl+X`), Copy (`Ctrl+C`), Paste (`Ctrl+V`), Delete (`Delete` key) with keyboard shortcuts
- Undo (`Ctrl+Z`) for paste operations (copy → trash, move → move back)
- Delete sends files to OS trash instead of permanent deletion
- Workspace root directory item at the top of the folder tree for easy navigation back to root

## [1.0.0] - 2026-03-18

### Added

- Thumbnail grid display in the Explorer sidebar
- Folder tree navigation with automatic media folder detection
- Custom preview panel with zoom, pan, and file navigation
- Thumbnail selection sync with preview panel
- Open thumbnails in editor pane via toolbar button
- Stable Diffusion metadata display (A1111 format) for PNG files
- ComfyUI metadata display with node graph prompt/settings extraction
- EXIF data display for JPEG files (Camera, Shooting, Image, GPS tags)
- Copy buttons for prompts and generation settings
- Configurable thumbnail size (small/medium/large) and fit mode (crop/fitHeight/fitWidth/fitCenter)
- File system watcher for automatic thumbnail refresh on file changes
- VS Code theme integration using CSS custom properties
- Keyboard shortcuts for preview panel (navigation, zoom, fit, metadata toggle)
