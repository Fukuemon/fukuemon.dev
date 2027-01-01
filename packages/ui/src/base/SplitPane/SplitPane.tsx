import { clsx } from "clsx";
import {
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useId,
  useRef,
  useState,
} from "react";

import styles from "./SplitPane.module.css";

const PERCENT = 100;

/** horizontal は 2 つの領域を左右に、vertical は上下に並べる。 */
export type SplitPaneOrientation = "horizontal" | "vertical";

/** 仕切りの値の単位。percent は全体に対する左か上の領域の割合、px は左か上の領域の幅か高さである。 */
type SplitPaneUnit = "percent" | "px";

/** 仕切りで大きさを変えられる 2 つの領域の props。大きさは SplitPane が持つ。 */
export type SplitPaneProps = {
  /** 仕切りの読み上げる名前。 */
  label: string;
  /** 左か上の領域。仕切りの値は、この領域の大きさである。単位は `unit` で選ぶ。 */
  primary: ReactNode;
  secondary: ReactNode;
  orientation?: SplitPaneOrientation;
  defaultSize?: number;
  unit?: SplitPaneUnit;
  /** true のときは、左か上の領域と仕切りを隠す。要素は残すので、中身の状態と大きさは保たれ、secondary は作り直されない。 */
  isPrimaryHidden?: boolean;
  /** 左か上の領域の要素の id。領域を開閉するボタンが `aria-controls` で指すときに渡す。 */
  primaryId?: string | undefined;
  /** 上下に並べるときに使う。true のときは、下の領域の高さを中身に合わせ、上の領域が残りを使い、仕切りを隠す。仕切りの値は残り、どちらの領域の要素も作り直さない。 */
  isSecondaryCollapsed?: boolean;
  /**
   * 仕切りの見た目。`surface` は、secondary を primary とは別の面の色で塗り、罫を濃い色の 1px にする。
   * 触る端末では、44px の仕切りを面の色の帯にして、中央につまみを出す。
   */
  boundary?: "line" | "surface";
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
 * マウスを載せたときは、罫を 2px の濃い線にする（packages/ui/design/components.md）。
 *
 * @param props - 仕切りの名前、2 つの領域の中身と、大きさの指定
 * @returns 2 つの領域と仕切りを持つ `<div>` 要素
 * @example
 * ```tsx
 * <SplitPane label="エディタと端末の境目" primary={editor} secondary={terminal} />
 * ```
 */
export function SplitPane({
  label,
  primary,
  secondary,
  orientation = "horizontal",
  defaultSize,
  unit = "percent",
  isPrimaryHidden = false,
  primaryId: givenPrimaryId,
  isSecondaryCollapsed = false,
  boundary = "line",
}: SplitPaneProps) {
  const range = RANGES[unit];
  const clamp = (value: number) => Math.min(range.max, Math.max(range.min, value));
  const ownPrimaryId = useId();
  const primaryId = givenPrimaryId ?? ownPrimaryId;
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
    setSize(clamp(Math.round(unit === "px" ? offset : (offset / whole) * PERCENT)));
  };

  return (
    <div
      className={clsx(
        styles["root"],
        !isHorizontal && styles["vertical"],
        boundary === "surface" && styles["surfaceBoundary"],
      )}
      ref={rootRef}
    >
      <div
        className={clsx(
          styles["primary"],
          unit === "px" && styles["primaryPx"],
          isSecondaryCollapsed && styles["primaryFill"],
        )}
        hidden={isPrimaryHidden}
        id={primaryId}
        // 大きさは決まった段を持たないので、style で渡す
        style={
          isSecondaryCollapsed ? undefined : { flexBasis: unit === "px" ? `${size}px` : `${size}%` }
        }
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
          styles["separator"],
          isHorizontal ? styles["separatorHorizontal"] : styles["separatorVertical"],
        )}
        data-focus-ring="inset"
        hidden={isPrimaryHidden || isSecondaryCollapsed}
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
            styles["line"],
            isHorizontal ? styles["lineHorizontal"] : styles["lineVertical"],
          )}
        />
      </div>
      <div
        className={clsx(styles["secondary"], isSecondaryCollapsed && styles["secondaryCollapsed"])}
      >
        {secondary}
      </div>
    </div>
  );
}
