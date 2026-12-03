import { clsx } from "clsx";
import {
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useId,
  useRef,
  useState,
} from "react";

/** horizontal は 2 つの領域を左右に、vertical は上下に並べる。 */
export type SplitPaneOrientation = "horizontal" | "vertical";

/** 仕切りの値の単位。percent は全体に対する左か上の領域の割合、px は左か上の領域の幅か高さである。 */
type SplitPaneUnit = "percent" | "px";

export type SplitPaneProps = {
  /** 仕切りの読み上げる名前。 */
  label: string;
  /** 左か上の領域。仕切りの値は、この領域の大きさである。単位は `unit` で選ぶ。 */
  primary: ReactNode;
  secondary: ReactNode;
  orientation?: SplitPaneOrientation;
  defaultSize?: number;
  unit?: SplitPaneUnit;
};

const RANGES: Record<SplitPaneUnit, { min: number; max: number; step: number; initial: number }> = {
  percent: { min: 20, max: 80, step: 5, initial: 50 },
  px: { min: 160, max: 480, step: 16, initial: 220 },
};

/**
 * 2 つの領域と、その間で動かせる仕切り。WAI-ARIA APG の Window Splitter のキーボードの操作に従う。
 * 仕切りにフォーカスがあるとき、左右に並べたら左右の矢印のキー、上下に並べたら上下の矢印のキーで動き、Home と End で最小と最大へ動く。
 * 割合のときは 20〜80% を 5% ずつ、px のときは 160〜480px を 16px ずつ動く。
 * 領域の間を空けず、1px の罫を引いて仕切る。押せる幅は 8px で、罫の上に重ね、両側の領域に 4px ずつかかる。触る端末では、押せる幅を 44px にし、両側の領域に重ねずに場所を取る。
 * マウスを載せたときは、罫を 2px の濃い線にする（docs/adr/0091-flush-panes-in-playground.md）。
 */
export function SplitPane({
  label,
  primary,
  secondary,
  orientation = "horizontal",
  defaultSize,
  unit = "percent",
}: SplitPaneProps) {
  const range = RANGES[unit];
  const clamp = (value: number) => Math.min(range.max, Math.max(range.min, value));
  const primaryId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const isDraggingRef = useRef(false);
  const [size, setSize] = useState(() => clamp(defaultSize ?? range.initial));
  const isHorizontal = orientation === "horizontal";

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const [decrease, increase] = isHorizontal
      ? ["ArrowLeft", "ArrowRight"]
      : ["ArrowUp", "ArrowDown"];
    const keys: Record<string, () => number> = {
      [decrease]: () => size - range.step,
      [increase]: () => size + range.step,
      Home: () => range.min,
      End: () => range.max,
    };
    const next = keys[event.key];
    if (!next) return;
    event.preventDefault();
    setSize(clamp(next()));
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current) return;
    const rect = rootRef.current?.getBoundingClientRect();
    if (!rect) return;
    const offset = isHorizontal ? event.clientX - rect.left : event.clientY - rect.top;
    const whole = isHorizontal ? rect.width : rect.height;
    setSize(clamp(Math.round(unit === "px" ? offset : (offset / whole) * 100)));
  };

  return (
    <div className={clsx("flex size-full", !isHorizontal && "flex-col")} ref={rootRef}>
      <div
        className={clsx("min-h-0 min-w-0 overflow-auto", unit === "px" && "shrink-0")}
        id={primaryId}
        // 大きさは決まった段を持たないので、style で渡す
        style={{ flexBasis: unit === "px" ? `${size}px` : `${size}%` }}
      >
        {primary}
      </div>
      <div
        aria-controls={primaryId}
        aria-label={label}
        aria-orientation={isHorizontal ? "vertical" : "horizontal"}
        aria-valuemax={range.max}
        aria-valuemin={range.min}
        aria-valuenow={size}
        className={clsx(
          // マウスで押す端末では、仕切りは場所を取らず、押せる幅を両側の領域に重ね、罫を境の上に引く。触る端末では、44px の押せる幅を領域に重ねず、場所に取る（docs/adr/0091-flush-panes-in-playground.md）
          "group relative z-10 flex shrink-0 touch-none justify-center focus-visible:focus-ring-inset",
          isHorizontal
            ? "-mx-1 w-2 cursor-col-resize pointer-coarse:mx-0 pointer-coarse:w-11"
            : "-my-1 h-2 cursor-row-resize flex-col pointer-coarse:my-0 pointer-coarse:h-11",
        )}
        onKeyDown={handleKeyDown}
        onPointerDown={(event) => {
          isDraggingRef.current = true;
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={handlePointerMove}
        onPointerUp={() => {
          isDraggingRef.current = false;
        }}
        onLostPointerCapture={() => {
          isDraggingRef.current = false;
        }}
        // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- 操作できる分割線は APG の Window Splitter で、hr は子を持てず、押せる領域の中に線を描けない
        role="separator"
        tabIndex={0}
      >
        <span
          aria-hidden="true"
          className={clsx(
            "bg-border transition-colors group-hover:bg-border-field forced-fill",
            isHorizontal ? "w-px group-hover:w-0.5" : "h-px group-hover:h-0.5",
          )}
        />
      </div>
      <div className="min-h-0 min-w-0 flex-1 overflow-auto">{secondary}</div>
    </div>
  );
}
