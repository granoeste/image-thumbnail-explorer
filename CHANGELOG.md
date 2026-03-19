# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
