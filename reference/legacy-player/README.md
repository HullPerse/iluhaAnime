# Legacy in-app player reference

Pinned Git source: `ef27caa22ccdb0333592fbdba4f7cf8a72e49ade`.

The legacy commands below apply to the pinned source checkout. The current checkout runs the [native cutover smoke](../../.docs/TESTING.md#optimized-player-smoke).

- [Development plan and agent handoff](PLAN.md)
- [Behavior, integrations and parity matrix](INVENTORY.md)
- [Candidate architecture and production approval gate](ARCHITECTURE.md)
- [Checkpoint, measurements and local evidence](../../.docs/reviews/native-player-2026-12-26.md)
- [Isolated native render and control probe](../native-player-poc/README.md)

## Repeat the baseline

Use the sibling `iluhaAnime-native-player` worktree or a separate worktree from the pinned revision. The patch in this directory makes the legacy executable use a dedicated E2E app identifier and limits harness process cleanup to that worktree/profile. If using a differently named worktree, update the process-path predicate to match its exact dedicated target first. The E2E launcher refuses executables without an isolated identity stamp and matching hash.

Run under PowerShell from the isolated worktree. Put the corpus JSON and temporary data outside the media library. The JSON needs `playlist` of at least two absolute local media files plus `hevc` and `multiTrack` absolute paths. For the visual timing run, point all primary entries to copies of a generated, full-frame magenta control clip stored under the scratch root. The screenshot probe checks the center pixel. Use a distinct test profile and port for concurrent runs.

```powershell
git apply --check reference/legacy-player/legacy-isolation.patch
git apply reference/legacy-player/legacy-isolation.patch
bun install --frozen-lockfile

$probeRoot = Join-Path (Get-Location) 'src-tauri/target-e2e/harness/rewrite'
$env:TEMP = Join-Path $probeRoot 'temp'
$env:TMP = $env:TEMP
New-Item -ItemType Directory -Force $env:TEMP | Out-Null
$env:E2E_CDP_PORT = '51845'
$env:BENCH_CORPUS = Join-Path $probeRoot 'corpus.json'
$env:BENCH_SERIES = '3'
$env:BENCH_RUNS = '3'
```

Seed `session_config.json` in the dedicated roaming app-data path `iluhaAnime.e2e-native-rewrite-ef27caa2` with DHT/UPnP disabled before launching a bench that does not reset its profile. The existing `run.ts --optimized` harness uses the patched seeder when resetting this profile. Use a closed loopback HTTP proxy and bypass localhost to keep the launch offline outside controlled fixtures. The report records the specific proxy and profile used.

```powershell
bun scripts/e2e/player-benchmark.ts --optimized --build
bun scripts/e2e/run.ts --optimized --suite=media
$env:E2E_ONLY = 'livePlaylist'
bun scripts/e2e/run.ts --optimized --suite=smoke
```

Raw outputs go to `src-tauri/target-e2e/harness/out`. Use `BENCH_SCREEN_CONTROL=1` with the synthetic corpus for the existing visible-pixel timing probe. Media suite preview generation requires `E2E_PREVIEW=1`. Measure display refresh, decoder, load/seek boundary, cache state and process group together with the raw run values.

Once isolated runs finish, confirm the inverse applies and revert the isolation patch in that worktree. Keep any unrelated changes outside this patch.

```powershell
git apply -R --check reference/legacy-player/legacy-isolation.patch
git apply -R reference/legacy-player/legacy-isolation.patch
```
