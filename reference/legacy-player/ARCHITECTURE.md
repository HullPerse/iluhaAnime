# Candidate architecture

Status: pre-production checkpoint. Compare against the pinned legacy baseline and review the gaps in the measurement report before approving implementation.

## Renderer and toolkit

| Candidate | GPU contract | Checkpoint disposition |
| --- | --- | --- |
| Win32, windows-rs, Direct2D/DirectWrite | D3D11 Render API targets a caller-owned flip-model swapchain back buffer. Direct2D draws onto the corresponding DXGI surface on the same device. The PoC does not allocate a staging texture or read video pixels to CPU. The measurement harness samples the composed desktop independently. | Lead candidate. Direct presentation, configurable Russian retro UI, tight ownership and no second UI runtime. Production still needs native UIA navigation/accessible names, rich settings widgets, high DPI and HDR surface behavior. |
| Qt Quick | `QSGD3D11Texture::fromNative` imports a 2D RGBA texture created on the scene graph device. Keep the texture render-target and shader-resource capable, submit mpv before the Qt pass on the scene graph render thread, bracket external commands, and retain the texture until the wrapper is retired. Qt composites the scene and owns Present. | No local interop run. Candidate if a Qt UI proof shows enough implementation benefit and retains the measured resource budget, licensing, render timing and visual parity. |
| Rune (`anomalyco/rune`) | The Windows media surface accepts shareable D3D11 textures with matching adapter LUID, a cached shared handle per slot, and acquire/release fences. Its Windows path copies the frame into pooled D3D12 storage on the GPU. | No local interop run. Candidate with a bounded ring if it preserves HDR/ASS and demonstrates a resource and UI maintenance advantage. |
| windows-window, windows-canvas, windows-animation | Window exposes its HWND. Canvas exposes the D3D11 device and native DXGI chain, but its built-in chain uses BGRA8 render-target-only buffers. That matches the failing surface shape of this PoC's pinned gpu-next repeated-draw path. Animation supplies the animation clock independently. | Use the raw, working swapchain for now. Consider windows-window for HWND lifecycle, or Canvas only after proving the intended RGBA8/UAV surface interop. |
| GPUI/Slint, alternative playback engines | Need a concrete route to a same-device or fenced surface, comparable deployment resources, accessibility, and exact picture/subtitle behavior. | Keep libmpv for the established format, ASS, seek and shader behavior until a candidate resolves a measured gap. |

Upstream stable [libmpv 0.42.0](https://github.com/mpv-player/mpv/releases/tag/v0.42.0) exposes Client API 2.6 and D3D11 render with `gpu`. Renderer selection is part of [Client API 2.7](https://github.com/mpv-player/mpv/blob/master/DOCS/client-api-changes.rst) in the 0.43 development line. The official pre-release build exercised here identifies itself as `v0.42.0-dev-gaf4a2cd74`, exposes 2.7, and accepted explicit `gpu-next` via `MPV_RENDER_PARAM_RENDERER`. The selection is separate from the D3D11 backend and requires `vo=libmpv`. The development branch default can fall back to `gpu`. See [render.h](https://github.com/mpv-player/mpv/blob/master/include/mpv/render.h) and [render_d3d11.h](https://github.com/mpv-player/mpv/blob/v0.42.0/include/mpv/render_d3d11.h).

Do not ship the probe DLL. Pin an audited Windows x64 artifact and its source/toolchain, verify SPDX and static dependency obligations, and preserve notices and corresponding source/relinking where applicable. Audit the full asset set, not just mpv's `-Dgpl=false`. Version-gate the API, verify symbols, constrain DLL search to the approved application location, and surface initialization failure. Review the [upstream licensing notes](https://github.com/mpv-player/mpv/blob/master/Copyright) and [Windows build instructions](https://github.com/mpv-player/mpv/blob/master/DOCS/compile-windows.md). Do not downgrade ASS, HDR, hardware decoding, or retained picture-processing features to fit an older stable binary. See the [accepted scope reductions](PLAN.md#accepted-scope-reductions-2026-12-29) for intentionally excluded effects.

Microsoft references: [windows-window HWND](https://docs.rs/windows-window/latest/windows_window/struct.Window.html#method.hwnd), [Canvas device](https://docs.rs/windows-canvas/latest/windows_canvas/struct.GpuDevice.html), [Canvas swapchain source](https://github.com/microsoft/windows-rs/blob/master/crates/libs/canvas/src/device.rs), [windows-animation](https://github.com/microsoft/windows-rs/blob/master/docs/crates/windows-animation.md).

Interop references: [DXGI flip model](https://learn.microsoft.com/en-us/windows/win32/direct3ddxgi/for-best-performance--use-dxgi-flip-model), [Direct2D device contexts](https://learn.microsoft.com/en-us/windows/win32/direct2d/devices-and-device-contexts), [Qt texture import](https://doc.qt.io/qt-6/qnativeinterface-qsgd3d11texture.html), [Qt device resources](https://doc.qt.io/qt-6/qsgrendererinterface.html), and [Rune Windows importer](https://github.com/anomalyco/rune/blob/dev/crates/rune-media-surface/src/native_surface/windows.rs).

## Proposed layout

```text
src-tauri/
  crates/
    media-parser/   Filename, folder, and sidecar classification
    player/
      Cargo.toml
      src/
        lib.rs
        engine/        Official binding subset, lifetime guards, typed mpv command/event translation
        session/       Session owner, epochs, state transitions, source and queue
        render/        D3D11/DXGI targets, resize, frame pacing, loss recovery
        ui/            Win32 shell, DPI, input, Direct2D controls and accessibility
        tracks/        Stable track descriptors, preferences, sidecars and restore
        preparation/   Preview and metadata scheduling through host services
  src/player/          Existing legacy player and later native integration adapter
```

Keep these responsibilities in focused files first and expand each into a directory only when needed. The crate root has no Tauri/WebView/browser, app database, torrent session, file watcher, provider client or global settings singleton. The application-side adapter is the integration boundary. The crate takes read-only typed source descriptors and reports deltas, lifecycle outcomes and watch checkpoints through a bounded host interface. Host calls existing Rust services and maps the resulting app state into player commands. Preserve existing external Tauri commands and feature selection when wiring the parallel path.

```mermaid
flowchart LR
    Shell["Main app and Player tab"] -->|"open, close, settings changes"| Host["App Rust adapter"]
    Host <-->|"shared services"| Store["SQLite, file index and watcher, torrent and providers"]
    Host <-->|"typed open and watch checkpoints"| Session["Session/control owner"]
    Input["Win32 UI and input"] <-->|"commands and UI deltas"| Session
    Session <-->|"typed mpv client API and events"| Mpv["libmpv client and decoder"]
    Mpv -->|"coalesced render wake"| Render["D3D11 and DXGI render owner"]
    Input -->|"latest layout and resize"| Render
    Render -->|"same-device video and D2D drawing"| Display["Swapchain and compositor"]
    Session <-->|"revision-bound prepare and results"| Work["Bounded preparation workers"]
    Work <-->|"reuse service APIs"| Host
```

- **Session owner.** Move existing renderer coordination for tracks, settings, stream switching, resume and playlist reconciliation behind typed Rust commands. Read mpv observations on the control owner. Coalesce UI deltas and interpolate position locally from time, clock and speed. A new open or replacement increments the source generation and invalidates queued work. Keep last desired seek and final exact seek, discard stale replies and do not assume an already-submitted seek can be undone.
- **Window and render owners.** The Win32 message thread owns input, focus, window state and accessibility. Render thread owns immediate context, swapchain, D2D resources, and render API calls. Do not block the render owner waiting for a control thread or user I/O. Callback code sets a wake flag and signals only. Use bounded/coalesced wakeups and Win32/DXGI wait primitives, then validate minimized/occluded behavior and avoid per-frame IPC. Video, subtitle and chrome geometry derive from the same layout decisions.
- **Render lifecycle.** Create the render context before loading media. Clear D3D11 state before mpv, restore/set overlay state, draw and present. Handle zero size and DPI explicitly. For resize detach D2D and release all old views before resizing. For removal/reset read the device reason, cancel old-generation work and recreate device, swapchain, brushes, and render context in dependency order. Verify the supported mpv reattachment strategy while saving time, pause, tracks and offsets. Keep callback data alive until unregistration/free, then stop owners and release devices, thread handles and DLL. See [ResizeBuffers](https://learn.microsoft.com/en-us/windows/win32/api/dxgi/nf-dxgi-idxgiswapchain-resizebuffers) and [device-loss handling](https://learn.microsoft.com/en-us/windows/uwp/gaming/handling-device-lost-scenarios).
- **Sources and tasks.** A typed `MediaSource` carries a validated local path, a torrent-resolved file and identifiers, or a Rust-resolved HTTP/HLS descriptor. Separate the logical episode from exact release identity. Reuse shared watcher/index and torrent progress. Use the existing watch and stream history stores. Child probes, network, sidecar scan and thumbnail/OP/ED work are cancellable, outside the render/control hot paths, and bounded by existing limits or measured budgets.
- **Settings compatibility.** Make the existing application persisted settings available at the host boundary through one typed snapshot and changed-field events. Stage policy for settings mutations from either UI and a migration before native becomes authoritative. Avoid a second settings store or per-frame reads. Map the existing palette/presets, Russian labels and effective keybinds into a single shared contract.

## Native media metadata

The playback crate owns local queue labeling, sidecar checks, and section-neighbor lookup. The app host supplies local paths and the existing sidecar scan results. The window consumes formatted labels. The active label is prepared on the host's blocking worker. The initial queue labels follow the first video frame and live updates use its background executor. The parser has worker-local bounded caches. Queue order and file rows are path-based, with release tags and version suffixes available in the label.

The episode lookup uses only neighboring numbers within matching series metadata. A separate path and physical-file check belongs at the detector boundary. The v1 preferences and stamped resume identities remain app-owned. [Media parser audit](MEDIA-PARSER-AUDIT.md)

## Vertical delivery after approval

1. Local/open/close/seek/error, device loss and repeat-release proof.
2. Embedded/sidecar tracks, output devices, settings and stable watch restore.
3. Full native chrome, timeline, playlist and keyboard/accessibility parity.
4. Saved folders, watcher/FTS, torrent completion and incremental playlist stability.
5. Controlled HTTP/HLS, variants/voice, watch history, retry and quality switching.
6. Thumbnail/OP-ED, loupe, HDR, SMTC, and parity/performance review, excluding CRT/VHS simulation, decorative cabinets, and user-facing screenshot capture/editor per the accepted product decision.

Before switching the default player, repeat release runs with the same media, profiles and display conditions, including 30 changes, multiple closes, input-to-display and compositor trace, hardware decode, GPU/VRAM, dropped frames, A/V sync and resource retention. Require results from both cohorts for any claimed benefit. Confirm the full [inventory](INVENTORY.md) and obtain separate cutover approval.
