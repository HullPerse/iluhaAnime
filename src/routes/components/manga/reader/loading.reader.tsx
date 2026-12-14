import ProgressBar from "@/components/shared/progress.component";

export function ReaderLoading({
  label,
  progress,
}: {
  label: string;
  progress?: { loaded: number; total: number | null } | null;
}) {
  return (
    <div
      role="status"
      data-manga-loading
      className="grid min-h-72 flex-1 place-content-center gap-2 text-center"
    >
      <span>{label}</span>
      <ProgressBar
        indeterminate={!progress?.total}
        value={progress?.loaded ?? 0}
        max={progress?.total ?? 1}
        className="h-3 w-40"
        ariaLabel={label}
      />
    </div>
  );
}
