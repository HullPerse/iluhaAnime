import { SmallLoader } from "@/components/shared/loader/small.loader";

export function EpisodeRowLoader({ loading }: { loading: boolean }) {
  if (!loading) return null;

  return (
    <span className="bg-field/70 absolute inset-0 flex items-center justify-center">
      <SmallLoader />
    </span>
  );
}
