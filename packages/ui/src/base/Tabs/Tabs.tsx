import { clsx } from "clsx";
import { type KeyboardEvent, type ReactNode, useId, useRef } from "react";

/** タブの 1 つ。closable のタブには閉じるボタンを付ける。 */
export type TabItem = {
  id: string;
  label: string;
  content: ReactNode;
  closable?: boolean;
  /** ラベルの左に描く印。`aria-hidden` にする。 */
  icon?: ReactNode;
};

export type TabsProps = {
  /** タブの並びの読み上げる名前。 */
  label: string;
  items: readonly TabItem[];
  selectedId: string;
  onSelect: (id: string) => void;
  /** 閉じるボタンか、選んだタブで Delete のキーを押したときに呼ぶ。 */
  onClose?: (id: string) => void;
  /**
   * パネルの形。`padded` は 16px の余白を取り、パネル自身を Tab のキーの順に入れる。
   * `flush` は余白とフォーカスを持たず、中身が自分でフォーカスを受けるときに使う（エディタのエンジン）。
   */
  panel?: "padded" | "flush";
  /**
   * compact は、タブを 32px の高さと 13px の文字、閉じるボタンを 28px、選んだタブの筆の線を 3px にする。触る端末（pointer: coarse）では、タブを 44px にし、閉じるボタンの見た目を 32px、押せる領域を 44px にする（apps/playground/adr/0009-dense-text-and-targets.md）。
   * コードを動かす画面のエディタのタブに使う（apps/playground/adr/0009-dense-text-and-targets.md）。
   */
  density?: "default" | "compact";
  /** タブの並びの右に置く操作（ヘルプのボタン、端末を足すボタン）。並びを横に送っても、右に残す。タブの並びの外に置くので、Tab のキーの順はタブの後になる。 */
  end?: ReactNode;
  /** subtle は、タブの帯を `surface-pane-subtle` で塗り、選んだタブだけをペインの面にする。コードを動かす画面の compact のタブに使う（packages/ui/design/components.md）。 */
  band?: "plain" | "subtle";
  /** タブの並び（`tablist`）に付ける `data-testid`。 */
  testId?: string;
};

/**
 * タブと、選んだタブのパネル。WAI-ARIA APG のタブのキーボードの操作に従う。
 * 左右の矢印のキーで隣のタブへ移って選び、Home と End で端へ移る。Tab のキーはパネルへ移る。
 * エディタのファイルのタブのために、閉じるボタンを足している。DADS のタブに無い要素である（packages/ui/design/components.md の「Tabs」）。
 * 閉じるボタンはマウスで押すためのもので、タブの隣に置き、読み上げと Tab のキーの順から外す。タブの並びの中にタブ以外の操作を置けないためである。
 * 閉じられるタブは、マウスの中ボタンでも閉じる。
 * キーボードと読み上げでは、選んだタブで Delete のキーを押して閉じる。閉じられるタブは `aria-keyshortcuts` でこのキーを示す。
 */
export function Tabs({
  label,
  items,
  selectedId,
  onSelect,
  onClose,
  panel = "padded",
  density = "default",
  end,
  band = "plain",
  testId,
}: TabsProps) {
  const isCompact = density === "compact";
  const baseId = useId();
  const tabRefs = useRef(new Map<string, HTMLButtonElement>());
  const selected = items.find((item) => item.id === selectedId) ?? items[0];

  const moveTo = (index: number) => {
    const item = items[(index + items.length) % items.length];
    if (!item) return;
    onSelect(item.id);
    tabRefs.current.get(item.id)?.focus();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number, item: TabItem) => {
    const keys: Record<string, () => void> = {
      ArrowRight: () => moveTo(index + 1),
      ArrowLeft: () => moveTo(index - 1),
      Home: () => moveTo(0),
      End: () => moveTo(items.length - 1),
      Delete: () => {
        if (item.closable) onClose?.(item.id);
      },
    };
    const action = keys[event.key];
    if (!action) return;
    event.preventDefault();
    action();
  };

  // 条件で出す操作は false か null で渡るので、描くものが無いときは包みを作らない
  const hasEnd = end !== undefined && end !== null && end !== false;
  const borderColor = isCompact ? "border-border/60" : "border-border";
  const bandColor = band === "subtle" && "bg-surface-pane-subtle hover-on-pane-subtle";
  const tabList = (
    <div
      aria-label={label}
      className={clsx(
        "flex overflow-x-auto",
        hasEnd ? "min-w-0 flex-1" : ["border-b", borderColor, bandColor],
      )}
      data-testid={testId}
      role="tablist"
    >
      {items.map((item, index) => {
        const isSelected = item.id === selected?.id;
        return (
          <div
            className={clsx(
              "relative flex shrink-0 items-center",
              band === "subtle" && isSelected && "bg-surface-pane",
            )}
            key={item.id}
          >
            {isSelected && (
              <span
                aria-hidden="true"
                className={clsx(
                  "pointer-events-none absolute inset-x-0 bottom-0 animate-stroke bg-primary stroke-brush forced-fill forced-solid",
                  isCompact ? "h-0.75" : "h-1",
                )}
              />
            )}
            <button
              aria-controls={`${baseId}-panel-${item.id}`}
              aria-keyshortcuts={item.closable ? "Delete" : undefined}
              aria-selected={isSelected}
              className={clsx(
                "flex cursor-pointer items-center transition-colors",
                isCompact ? "focus-visible:focus-ring-inset" : "focus-visible:focus-ring",
                isCompact
                  ? "h-8 gap-1.5 px-3 text-label-compact pointer-coarse:h-11"
                  : "h-11 gap-2 px-4 text-label",
                isSelected ? "text-text" : "text-text-secondary hover:text-text",
              )}
              id={`${baseId}-tab-${item.id}`}
              onAuxClick={(event) => {
                if (event.button !== 1 || !item.closable) return;
                event.preventDefault();
                onClose?.(item.id);
              }}
              onClick={() => onSelect(item.id)}
              // 中ボタンの押下で始まる自動スクロールを止める
              onMouseDown={(event) => {
                if (event.button === 1 && item.closable) event.preventDefault();
              }}
              onKeyDown={(event) => handleKeyDown(event, index, item)}
              ref={(node) => {
                if (node) tabRefs.current.set(item.id, node);
                else tabRefs.current.delete(item.id);
              }}
              role="tab"
              tabIndex={isSelected ? 0 : -1}
              type="button"
            >
              {item.icon}
              {item.label}
            </button>
            {item.closable && (
              <button
                aria-hidden="true"
                aria-label={`${item.label} を閉じる`}
                className={clsx(
                  "inline-grid cursor-pointer place-items-center text-text-secondary transition-colors hover:text-text",
                  isCompact ? "focus-visible:focus-ring-inset" : "focus-visible:focus-ring",
                  isCompact
                    ? "relative size-7 rounded-control-compact pointer-coarse:mx-1.5 pointer-coarse:size-8 pointer-coarse:after:absolute pointer-coarse:after:-inset-1.5"
                    : "size-11 rounded-control",
                )}
                onClick={() => onClose?.(item.id)}
                tabIndex={-1}
                type="button"
              >
                <svg aria-hidden="true" height="16" viewBox="0 0 16 16" width="16">
                  <path
                    d="M4 4l8 8M12 4l-8 8"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                  />
                </svg>
              </button>
            )}
          </div>
        );
      })}
    </div>
  );

  return (
    <div className={clsx("flex flex-col", panel === "flush" && "min-h-0 flex-1")}>
      {!hasEnd ? (
        tabList
      ) : (
        // 右の操作は、タブの並びと一緒に横に送らない。罫は並びと操作の下に通して引く
        <div className={clsx("flex border-b", borderColor, bandColor)}>
          {tabList}
          <div className="flex shrink-0 items-center pr-1 pointer-coarse:pr-1.5">{end}</div>
        </div>
      )}
      {/* パネルに key を付けない。どのタブにも同じ中身を渡す呼び出し側（apps/playground の BottomTabs）が、タブを替えても中身の状態を残せるようにするためである */}
      {selected && (
        <div
          aria-labelledby={`${baseId}-tab-${selected.id}`}
          className={
            panel === "padded" ? "p-4 focus-visible:focus-ring" : "flex min-h-0 flex-1 flex-col"
          }
          id={`${baseId}-panel-${selected.id}`}
          role="tabpanel"
          tabIndex={panel === "padded" ? 0 : undefined}
        >
          {selected.content}
        </div>
      )}
    </div>
  );
}
