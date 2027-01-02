# Native media parser audit

The native player uses the Rust parser for labels, queue grouping, sidecar eligibility and section-neighbor selection.

## Regression coverage

The shared 131-case fixture contract, cache-state check, and targeted Rust cases cover filename metadata, prototype-like tokens, numeric saturation, exact pair keys, cache churn, and directory context isolation. The historical comparison and benchmark material is kept locally. [Differential audit](../../src-tauri/crates/media-parser/comparison/DIFFERENTIAL_REPORT.md) · [Performance audit](../../src-tauri/crates/media-parser/comparison/BENCHMARK_REPORT.md)


## Player integration

| Behavior | Before | After |
| --- | --- | --- |
| Local window, playlist and neighbor preview titles | Raw filename stem | Parsed title, arc, season, part, episode/range/title, specials and available release/version cues. Filename stem remains the display fallback. |
| Folder hints | Limited to the existing playback filename identity rules | Same parser context as filename resolution. Native display and grouping can recover a recognized folder season for a leading-number result while preserving the original serialized comparison contract. |
| Sidecars | Extension list, depth limit and filename prefix | Existing scanner plus a semantic veto for a conflicting episode, range, season or special. Exact stems and unknown formats retain the existing eligibility. Paths and stream ordinals still identify loaded sidecars. |
| Section analysis input | Legacy nearest playlist row using title-prefix heuristics | A native typed lookup uses exact series, season, part, year, sequel, arc and variant metadata. It prefers the next numbered TV episode, then the previous one. Specials, ranges, non-drive paths and ambiguous releases are skipped. Conflicting release candidates are resolved only when one matches the current release family. |
| Watch position and track preferences | Path records, file stamps, and versioned release preference keys | Same keys and rules. The limited v1 filename mapping is retained solely for persisted preference compatibility. |

Queue order and playback navigation retain the supplied paths and order. The initial selected label is parsed on the app blocking worker. Bulk labels start after the first frame and run off the UI thread, as do added or renamed file labels. The existing queue remains usable with filename fallbacks while labels are being prepared. The host calls the Rust APIs directly.

At the parser checkpoint the section-neighbor lookup was tested independently of playback. The subsequent native OP/ED work connected it directly to the live host. [Current state](PLAN.md#native-queue-oped)

## Reproduction

From the repository root, run `cargo test --manifest-path src-tauri/Cargo.toml --locked -p media-parser --features serde`. The suite reads the checked-in shared fixtures and runs without a local media library, generated result files, or a full-output baseline.
