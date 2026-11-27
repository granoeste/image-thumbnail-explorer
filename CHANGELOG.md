# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
