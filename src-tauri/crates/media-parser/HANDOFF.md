# Media parser handoff

The Rust crate parses media names and directory context as strings. The native player uses it for queue labels, episode grouping, and sidecar selection. The crate provides the existing `MediaParser` APIs and cache statistics. Its inputs require no filesystem scan.

## Regression coverage

- The shared 131 fixtures and curated expected fields under `src/tests/lib/media/` cover the parser contract. The Rust suite also compares each warm result with a fresh parser and checks repeat-hit identity.
- Small regressions cover prototype-like tokens, numeric saturation, directory cache isolation, newline-delimiter collisions, bounded allocation and eviction, concurrent use, and path normalization.
- The one-off audit inputs, full-output snapshots and generated reports are local artifacts. The two comparison summaries document the retained verification scope.

Run from the repository root:

```powershell
cargo test --manifest-path src-tauri/Cargo.toml --locked -p media-parser --features serde
cargo check --manifest-path src-tauri/Cargo.toml --locked -p media-parser --no-default-features
```

The `dump` and `diff_dump` examples can inspect caller-supplied JSON locally. Keep generated output outside tracked paths and use synthetic inputs for shared evidence.
