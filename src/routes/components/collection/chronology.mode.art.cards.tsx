import { cn } from "cn";

function ChronologyModeArt({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 160 120"
      className={cn("daily-mode-art", className)}
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      <path d="M16 20h128v80H16z" fill="var(--color-secondary)" />
      <path d="M20 24h120v72H20z" fill="var(--color-field)" />
      <path d="M20 24h120v9H20z" fill="#000080" />
      <path d="M27 27h24v3H27z" fill="#fff" />

      <path d="M29 40h28v36H29zm37 0h28v36H66zm37 0h28v36h-28z" fill="var(--color-secondary)" />
      <path d="M32 43h22v24H32z" fill="#4fb3c4" />
      <path d="M32 61h5v-6h5v-5h5v7h7v10H32z" fill="#006666" />
      <path d="M69 43h22v24H69z" fill="#956dba" />
      <path d="M72 61h5V51h6v4h5v12H72z" fill="#3f3268" />
      <path d="M106 43h22v24h-22z" fill="#dc9b50" />
      <path d="M106 61h7v-7h5v4h5v4h5v5h-22z" fill="#874323" />
      <path d="M34 70h16v3H34zm37 0h16v3H71zm37 0h16v3h-16z" fill="#fff" />

      <path d="M37 84h86v3H37z" fill="#008080" />
      <path d="M39 81h7v9h-7zm37 0h7v9h-7zm37 0h7v9h-7z" fill="#008080" />
      <path d="M123 80h3v3h3v5h-3v3h-3z" fill="#008080" />
    </svg>
  );
}

export default ChronologyModeArt;
