const EXTRA_MARKERS: readonly ["_upscaled", "_converted"] = ["_upscaled", "_converted"];

export function isExtraFile(path: string): boolean {
  const name = path.replaceAll("\\", "/").split("/").pop()?.toLowerCase() ?? "";

  return EXTRA_MARKERS.some((marker) => name.includes(marker));
}
