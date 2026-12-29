import type {
  Dispatch,
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
  ReactNode,
  RefObject,
  SetStateAction,
} from "react";

export interface DualSliderKeyProps {
  min: number;
  max: number;
  step: number;
  value: [number, number];
  onChange: (v: [number, number]) => void;
}

export interface DualSliderTrackProps {
  label: string | undefined;
  min: number;
  max: number;
  value: [number, number];
  sliderRef: RefObject<HTMLDivElement | null>;
  handleMouseDown: (e: ReactMouseEvent<HTMLDivElement, MouseEvent>) => void;
  low: number;
  high: number;
  sliderLabel: string;
  suffix: ReactNode;
  handleButtonMouseDown: (e: ReactMouseEvent<HTMLButtonElement, MouseEvent>) => void;
  handleKeyDown: (e: ReactKeyboardEvent<HTMLButtonElement>) => void;
  setDragTarget: Dispatch<SetStateAction<"max" | "min" | null>>;
  handleButtonKeyDown: (e: ReactKeyboardEvent<HTMLButtonElement>) => void;
}

export interface DualSliderValueProps {
  value: [number, number];
  suffix: ReactNode;
}
