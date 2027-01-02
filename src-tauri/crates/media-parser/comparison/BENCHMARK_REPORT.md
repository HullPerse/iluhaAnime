# Media parser performance audit

The original parser comparison used cold, warm, and parallel workloads. The durable regression suite checks exact cache keys, hit identity, bounded growth, eviction, and independent parser instances. These checks use synthetic strings and run without media or benchmark snapshots.

Historical benchmark inputs, individual results and one-off tooling are held with the local audit materials. Reproduce new comparisons with caller-supplied synthetic data and keep the raw output in the local results directory. See the [media parser handoff](../HANDOFF.md) for the automated verification commands.
