import { useI18n } from "@/hooks/i18n.hook";

function ImageFallback({ alt }: { alt: string }) {
  const { t } = useI18n();
  const unavailable = t("image.unavailable");

  return (
    <div className="image-fallback" role="img" aria-label={alt || unavailable}>
      <span className="image-fallback-emboss" aria-hidden />
      <span className="image-fallback-caption text-xs" aria-hidden>
        {unavailable}
      </span>
    </div>
  );
}

export default ImageFallback;
