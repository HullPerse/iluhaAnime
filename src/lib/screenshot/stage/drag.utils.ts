import { appendPoint, withDraft } from "@/lib/core/graphics/annotation.utils";
import type {
  StageFinishOptions,
  StageStrokeOptions,
  StageTextDragOptions,
} from "@/types/ui/screenshot/stage";

export function extendStroke({
  drag,
  draftRef,
  setCurrentDraft,
  toSourceWithPan,
  event,
  pan,
}: StageStrokeOptions) {
  drag.moved = true;
  const previous = draftRef.current;

  if (!previous || previous.kind !== "stroke") return;
  const point = toSourceWithPan(event.clientX, event.clientY, pan);
  setCurrentDraft({ ...previous, points: appendPoint(previous.points, point) });
}

export function dragText({ drag, items, view, setCurrentDraft, event, pan }: StageTextDragOptions) {
  const target = items.find((item) => item.id === drag.itemId);

  if (!target || target.kind !== "text") return;
  drag.moved = true;
  const scaleValue = view.scale > 0 ? view.scale : 1;
  setCurrentDraft({
    ...target,
    point: {
      x: target.point.x + (event.clientX - drag.pointerX - (pan.x - drag.panStart.x)) / scaleValue,
      y: target.point.y + (event.clientY - drag.pointerY - (pan.y - drag.panStart.y)) / scaleValue,
    },
  });
}

export function finishStageDrag({
  drag,
  draftRef,
  items,
  onCommit,
  setCurrentDraft,
}: StageFinishOptions) {
  const finished = draftRef.current;

  if (drag.mode === "draw" && finished) {
    onCommit([...items, finished]);
    setCurrentDraft(null);

    return;
  }

  if (drag.mode === "text-move" && finished && drag.moved) {
    onCommit(withDraft(items, finished));
    setCurrentDraft(null);

    return;
  }

  if (finished) setCurrentDraft(null);
}
