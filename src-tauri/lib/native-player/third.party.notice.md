# Native player third-party notices

The Windows package ships a dedicated libmpv runtime for the Rust/GPUI native
player at `lib/native-player/libmpv-native-2.dll`.

## libmpv / mpv

- Version: `v0.42.0-dev-gaf4a2cd74` (mpv commit `af4a2cd74959d5f734f3d772dae7362c661cf740`).
- Source: https://github.com/mpv-player/mpv/tree/af4a2cd74959d5f734f3d772dae7362c661cf740
- Upstream release: https://github.com/mpv-player/mpv/releases/tag/git-release (CI run 50751117642).
- Archive SHA-256: `48310097458c69cb83cd7eff55434db3ab5d72bebc0d5ef83e0458afa2fb87ad`.
- DLL SHA-256 before rename: `1e001191606f0926eac409464673c162f376d767a64d190184a7f0957538f633`.
- License: LGPL. The upstream archive includes `LICENSE.LGPL` (GNU LGPL 2.1), copied as `LICENSE.LGPL`.

## FFmpeg

- Version embedded by the DLL: `FFmpeg version git-2026-12-21-a6e9c95` (commit `a6e9c950d7ca1bba1d137795ffaf3d63366a5a95`).
- Source: https://github.com/FFmpeg/FFmpeg/tree/a6e9c950d7ca1bba1d137795ffaf3d63366a5a95
- The binary reports `libavcodec license: LGPL version 3 or later`; its build configuration uses `--enable-version3` and disables `libx264`, `libx265`, `libxvid` and `libxavs2`. GNU LGPL 3.0 text is copied as `COPYING.LGPLv3`.
- Static dependencies and exact package versions are recorded in `build-details.md`. The DLL imports only Windows system DLLs; it does not require a separate FFmpeg or Visual C++ runtime installation.

## Distribution notes

The DLL bytes are unchanged; only the packaged filename is changed from `libmpv-2.dll` to `libmpv-native-2.dll` so that the legacy and native players can load their own libmpv builds in one process.

Before public release, the release process must publish the complete third-party license bundle and corresponding-source offer for the statically linked components listed in `build-details.md`, and must include the legacy player's `libmpv-2.dll` and `libmpv-wrapper.dll` notices. `LICENSE.LGPL`, `COPYING.LGPLv3`, `build-details.md` and this notice are staged with the native DLL and included by the Tauri resource mapping.
