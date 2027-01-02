# Windows player distribution inventory

The package uses one pinned libmpv build. Packaging preflight verifies its identity and the presence of four native notice files. Public distribution still requires the source and notice checks below.

| Component | Evidence and declaration | Distribution status |
| --- | --- | --- |
| Native `libmpv-native-2.dll` | x64, Client API 2.7, mpv `af4a2cd74959d5f734f3d772dae7362c661cf740`. The pinned archive supplied LGPL 2.1 text. The DLL contains statically built FFmpeg `a6e9c950d7ca1bba1d137795ffaf3d63366a5a95`, whose libavcodec reports LGPL 3 or later. | LGPL 2.1 and 3.0 texts, version notes, hashes and upstream paths are present. The complete matching source bundle, build patches and static dependency notices still need confirmation. [Native notice](../../src-tauri/lib/native-player/third.party.notice.md) · [FFmpeg project guidance](https://ffmpeg.org/legal.html) |
| App executable and linked Rust dependencies | The app and media-parser manifests declare MIT. The internal player and UI manifests still need license declarations. | Reconcile the current Windows graph with shipped code and its notices, confirm coverage for both internal crates, and collect notices for native C dependencies such as SQLite. |
| Shell JavaScript, fonts, icons and shader resources | The shader resource map ships the 47 Anime4K shaders used for offline media processing. | Match the shipped JavaScript and asset set to its notices. Review fonts, icons and shader licenses individually. [Shader notice example](../../src-tauri/resources/shaders/Anime4K_Clamp_Highlights.glsl) |
| Platform prerequisites | The native DLL imports Windows system APIs and UCRT contract DLLs. The Tauri shell uses the WebView2 runtime. | Verify availability on a clean Windows image and document each prerequisite under its redistribution terms. |

## Static dependencies of the native DLL

The pinned binary embeds an FFmpeg configure string with `--enable-static --disable-shared`, `--enable-version3`, and disabled x264, x265, Xvid and xavs2. The declared feature list includes the following components. Exact link membership and the matching notices need a linker map or an equivalent build record.

| Group | Candidates from the embedded configure string and upstream build details |
| --- | --- |
| Decode, encode, audio and image | dav1d, AOM, SVT-AV1, LCEVC, aribb24, aribcaption, Game Music Emu, Kvazaar, JPEG XL, LAME, Opus, Vorbis, Theora, libvpx, libwebp, OpenCORE AMR, OpenH264, OpenJPEG, OpenMPT, libsoxr, TwoLAME, uavs3d, VVenC, zimg and libvmaf |
| Text, rendering and device support | fontconfig, HarfBuzz, FreeType, FriBidi, libass, libplacebo, Little CMS, Vulkan headers, OpenCL, AMF, ffnvcodec, libvpl, VA-API, SDL2, LV2, shaderc and SPIRV-Cross |
| Containers, transport and support | libbluray, libarchive, libcurl, librist, libssh, SRT, ZeroMQ, libxml2, GMP, zlib, Snappy, liblzma, iconv, chromaprint, LuaJIT, uchardet, libsixel and toolchain runtime support |
| Transitive and build candidates | OpenSSL, Brotli, nghttp2/3, ngtcp2, libpsl, zstd and the remaining packages in the upstream archive's version inventory |

The upstream environment inventory includes packages and tools used during the build. The final configure line disables rav1e, librsvg and OpenAL despite earlier enable flags. Use the actual linker provenance and sources to resolve the outstanding licenses before publishing. [Upstream inventory](../../src-tauri/lib/native-player/build-details.md) · [Embedded configure and PE imports](../../src-tauri/target-e2e/harness/rewrite/packaging/dll-build-options.jsonl)
