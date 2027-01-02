# Native Windows player

The local playback crate belongs to the src-tauri Cargo workspace and provides a standalone CLI. It accepts a trusted absolute DLL path and an existing local file. Use an x64 libmpv 2.7 build that supports the D3D11 Render API and explicitly accepts `gpu-next`. The current application bundle contains the legacy API 2.5 DLL. Probe DLL provenance is recorded in the [checkpoint](../../../.docs/reviews/native-player-2026-12-26.md).

```powershell
cargo run --manifest-path src-tauri/crates/player/Cargo.toml --release --locked -- $dll $video --mute
```

The [media parser audit](../../../reference/legacy-player/MEDIA-PARSER-AUDIT.md) covers the shared filename parser, local queue metadata, sidecar eligibility and the section-neighbor lookup.

Space or click toggles playback. Left and Right seek by five seconds. B cycles audio and V cycles subtitles. F or F11 toggles fullscreen. Escape leaves fullscreen or closes the window.

Use `play_local_with_observer` to receive typed snapshots on the calling window thread. The observer receives the latest pending state, with intermediate updates coalesced. `Ready` indicates that libmpv has loaded the file. Position samples carry their observation time. Track IDs are local to the loaded file. Keep the observer brief and use `--trace-state` to inspect the snapshots from the CLI.

The Win32 thread owns the window and dispatches input while the render thread owns D3D11, DXGI, Direct2D, and the libmpv render context. The libmpv client worker owns event consumption and asynchronous commands. Resize requests replace the pending geometry. Pending relative seeks coalesce before submission. Minimized windows consume render updates without submitting a visible frame. On close, the GUI requests a libmpv stop and keeps dispatching messages. Once mpv acknowledges the stop, the render worker releases the render context and GPU objects. The GUI then joins the client worker. The stop wait has a 1.5-second fallback.

The crate scope is local playback, error propagation, and the window and render lifecycle. HDR validation, broader controls and accessibility, durable persistence, sources and host integration are subsequent slices. Application bundle and Tauri commands belong to the legacy host during isolated development.

## Device recovery

The render worker waits for the D3D11 removal event as well as work notifications. Device removal/reset and related render errors capture the latest typed playback snapshot before GPU teardown. The same Win32 window then starts a fresh libmpv session, device and swapchain, and reloads the same local file using the observed position, playback speed, pause and embedded track selections. The observer publishes Recovering and returns to Ready on libmpv playback restart. Recovery permits up to two rebuilds per window lifetime.

The checkpoint for GPU recovery is in memory.

The optional recovery-probe Cargo feature lets the local validation harness signal the renderer's removal event. This validates teardown, reconstruction, position and track restore without resetting the desktop GPU. Physical driver reset, adapter removal, HDR and external sidecar track restore need separate verification.
## Rust application integration

The opt-in Tauri command `player_open_native_local` accepts a local file path and optional complete settings snapshot. The application locates libmpv 2.7 in `lib/native-player/libmpv-native-2.dll` beneath its resource directory. The packaged filename is renamed from upstream `libmpv-2.dll` so the legacy and native loaders cannot resolve each other's module by base name in one process. Release packaging of that DLL and routing the main Player tab are separate steps. The native crate has no SQLite or Tauri dependency.

The Rust adapter uses the existing shared app cache and write lock. In the player namespace, the legacy watch row holds position, duration and delays. A versioned track row holds embedded selections and the file size and modification time. A versioned global settings row holds volume, mute, decoder and seek mode. The player observes volume and mute changes, and writes these rows through one SQLite transaction. Periodic saves use a bounded writer, and a final save runs after window teardown.

The native path uses one Tauri call to open and no JS or localStorage during playback or restore. It reads legacy SQLite watch rows. Legacy WebView-only settings and track selections can be imported through a future compatibility migration. External sidecars and cross-release track matching remain separate work.