import Modal from "@/components/shared/modal.component";
import { fileNameFromPath } from "@hullperse/hp_utils/media/parse";
import { formatParsedTitle } from "@/lib/player/player.title.utils";
import { framePager } from "@/lib/player/upscale.modal.utils";
import { PreviewZoom } from "@/routes/components/player/preview/zoom.preview";
import UpscaleConfigView from "@/routes/components/player/upscale/config.view.upscale";
import { UpscaleProgressPanel } from "@/routes/components/player/upscale/progress.upscale";
import { UpscaleStatusPanels } from "@/routes/components/player/upscale/status.upscale";
import type { UpscaleModalProps } from "@/types/core/upscale/modal";

function UpscaleModal({ state, setup, start, panel }: UpscaleModalProps) {
  const {
    open,
    zoomedFrame,
    t,
    activeTab,
    parseTitlesPlayer,
    filePath,
    preview,
    zoomedIndex,
    setZoomedIndex,
    setActiveTab,
    resolution,
    setResolution,
    upscaler,
    setUpscaler,
    quality,
    setQuality,
    videoCodec,
    setVideoCodec,
    fpsValue,
    setFpsValue,
    gpuBackend,
    setGpuBackend,
    anime4kPreset,
    selectedShaders,
    setSelectedShaders,
    temporalDenoise,
    setTemporalDenoise,
    suggestion,
    ffmpegStatus,
    setFfmpegStatus,
    targetFormat,
    setTargetFormat,
    copyStreams,
    setCopyStreams,
    activeItem,
    localError,
  } = state;
  const { handlePresetChange } = setup;
  const { handleStartUpscale, handleStartConvert, handleCancel } = start;
  const {
    handleAddToQueue,
    handleClose,
    showConfig,
    showProgress,
    gpuOptions,
    handleSetZoomedIndex,
  } = panel;

  return (
    open && (
      <Modal
        header={
          zoomedFrame
            ? `${Math.round(zoomedFrame.timestamp)}s`
            : `${t(activeTab === "upscale" ? "player.tab.upscale" : "player.tab.convert")}: ${parseTitlesPlayer ? formatParsedTitle(filePath, t) : fileNameFromPath(filePath)}`
        }
        onClose={handleClose}
        onBack={zoomedFrame ? () => setZoomedIndex(null) : undefined}
        pager={framePager(preview.frames, zoomedIndex, t("common.frames"), setZoomedIndex)}
        className="min-w-xl"
      >
        {zoomedFrame ? (
          <PreviewZoom frame={zoomedFrame} />
        ) : (
          <>
            {showConfig && (
              <UpscaleConfigView
                filePath={filePath}
                activeTab={activeTab}
                onTabChange={setActiveTab}
                resolution={resolution}
                onResolution={setResolution}
                upscaler={upscaler}
                onUpscaler={setUpscaler}
                quality={quality}
                onQuality={setQuality}
                videoCodec={videoCodec}
                onVideoCodec={setVideoCodec}
                fpsValue={fpsValue}
                onFpsValue={setFpsValue}
                gpuBackend={gpuBackend}
                onGpuBackend={setGpuBackend}
                gpuOptions={gpuOptions}
                anime4kPreset={anime4kPreset}
                onPresetChange={handlePresetChange}
                selectedShaders={selectedShaders}
                onShaders={setSelectedShaders}
                temporalDenoise={temporalDenoise}
                onTemporalDenoise={setTemporalDenoise}
                suggestion={suggestion ?? null}
                ffmpegStatus={ffmpegStatus}
                onFfmpegStatus={setFfmpegStatus}
                targetFormat={targetFormat}
                onTargetFormat={setTargetFormat}
                copyStreams={copyStreams}
                onCopyStreams={setCopyStreams}
                preview={preview}
                onPreviewZoom={handleSetZoomedIndex}
                onCancel={handleClose}
                onQueue={handleAddToQueue}
                onStartUpscale={handleStartUpscale}
                onStartConvert={handleStartConvert}
              />
            )}

            {showProgress && activeItem && (
              <UpscaleProgressPanel activeItem={activeItem} onCancel={handleCancel} />
            )}

            <UpscaleStatusPanels
              localError={localError}
              activeItem={activeItem}
              onClose={handleClose}
            />
          </>
        )}
      </Modal>
    )
  );
}

export default UpscaleModal;
