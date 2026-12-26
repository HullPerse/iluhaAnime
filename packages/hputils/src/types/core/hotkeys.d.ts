export type Modifiers = {
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
};

export type Hotkey<Action extends string> = {
  action: Action;
  code: string;
  modifiers?: Modifiers | "any";
  repeat?: "once" | "hold";
};
