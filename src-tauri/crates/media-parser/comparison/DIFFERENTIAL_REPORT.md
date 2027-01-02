# Media parser differential audit

The original port audit compared the TypeScript and Rust parsers across shared fixtures, generated cases, and an isolated local run. The durable suite uses the shared synthetic fixture contract and focused Rust assertions. The corpora, serialized output snapshots, detailed diffs and audit drivers are local artifacts.

The retained tests exercise the regressions identified by the original comparison. Prototype-like names keep their title and language types. A filename or sidecar cannot inherit language from a previously parsed file in the same folder. Embedded newlines cannot alias two distinct parse-cache keys. Oversized episode and version numbers saturate at the Rust numeric boundary. Warm and fresh parses agree for the shared fixtures.

From the repository root, run `cargo test --manifest-path src-tauri/Cargo.toml --locked -p media-parser --features serde`.
