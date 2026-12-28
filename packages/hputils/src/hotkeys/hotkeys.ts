import { isInstanceOf } from "../is/is.ts";
import type { Hotkey, Modifiers } from "../types/core/hotkeys.d.ts";

function chordKey(
  code: string,
  { ctrlKey = false, metaKey = false, shiftKey = false, altKey = false }: Modifiers = {},
) {
  return `${code}:${ctrlKey}:${metaKey}:${shiftKey}:${altKey}`;
}

function isEditing(target: EventTarget | null) {
  return (
    isInstanceOf(target, HTMLElement) &&
    (target.isContentEditable ||
      target.closest(
        'input:not([type="range"]), textarea, select, [role="textbox"], [data-no-hotkeys]',
      ))
  );
}

/**
 * Registers shortcuts by physical key code, skipping text editing and IME events.
 * A matching handler cancels the default action unless it returns false.
 * @param target Window or element that receives keydown events.
 * @param bindings Chords to register. Exact modifiers take precedence over a wildcard binding.
 * @param onAction Dispatches the action with the original event. Return false to allow the browser default.
 * @returns A function that removes the keyboard listener.
 */
export function subscribeHotkeys<Action extends string>(
  target: Window | HTMLElement,
  bindings: readonly Hotkey<Action>[],
  onAction: (action: Action, event: KeyboardEvent) => boolean | void,
): () => void {
  const registry = new Map(
    bindings.map((binding) => [
      binding.modifiers === "any" ? binding.code : chordKey(binding.code, binding.modifiers),
      binding,
    ]),
  );

  const onKeyDown = (event: Event) => {
    if (!isInstanceOf(event, KeyboardEvent)) return;
    if (event.defaultPrevented || event.isComposing || isEditing(event.target)) return;

    const binding = registry.get(chordKey(event.code, event)) ?? registry.get(event.code);
    if (!binding || (event.repeat && binding.repeat !== "hold")) return;
    if (onAction(binding.action, event) !== false) event.preventDefault();
  };

  target.addEventListener("keydown", onKeyDown);

  return () => target.removeEventListener("keydown", onKeyDown);
}

export type { Hotkey, Modifiers } from "../types/core/hotkeys.d.ts";
