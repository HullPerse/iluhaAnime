import type { StagePictureProps } from "@/types/ui/screenshot/stage";

function StagePicture({ src, alt, scale }: StagePictureProps) {
  return (
    <img
      src={src}
      alt={alt}
      draggable={false}
      className="absolute inset-0 h-full w-full object-contain select-none"
      style={{
        transform: `translate(${scale.pan.x}px, ${scale.pan.y}px) scale(${scale.zoom})`,
      }}
    />
  );
}

export default StagePicture;
