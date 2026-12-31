import { ActionMenu, type ActionMenuProps } from "../../base/ActionMenu/ActionMenu";
import { useThemeItems } from "../useThemeItems/useThemeItems";

const icon = (
  <svg aria-hidden="true" height="20" viewBox="0 0 20 20" width="20">
    <circle cx="10" cy="10" fill="none" r="7.25" stroke="currentColor" strokeWidth="1.5" />
    <path d="M10 2.75a7.25 7.25 0 0 1 0 14.5z" fill="currentColor" />
  </svg>
);

/** `ThemeMenu` の props。 */
export type ThemeMenuProps = {
  /** 開くボタンの `data-testid`。項目には `<testId>-<値>` を付ける。 */
  testId?: string;
  /** `ActionMenu` の `density`。 */
  density?: ActionMenuProps["density"];
  /** `ActionMenu` の `triggerSize`。 */
  triggerSize?: ActionMenuProps["triggerSize"];
};

/**
 * ライトとダークを選ぶボタンとメニュー。まだ選んでいないときは「自動」を今の値にする。
 *
 * @param props - `data-testid`、項目の密度、開くボタンの大きさ
 * @returns 開くボタンと、開いている間だけメニューを持つ `<span>` 要素
 * @example
 * ```tsx
 * <ThemeMenu testId="site-header-theme" />
 * ```
 */
export function ThemeMenu({ testId, density, triggerSize }: ThemeMenuProps) {
  const items = useThemeItems();
  const name = items.find((item) => item.isChecked)?.label;
  return (
    <ActionMenu
      {...(density && { density })}
      {...(triggerSize && { triggerSize })}
      icon={icon}
      items={items.map((item) => ({
        ...item,
        ...(testId && { testId: `${testId}-${item.id}` }),
      }))}
      label={`明るさ: ${name}`}
      mark={{ "data-element": "明るさの切り替え", "data-kind": "操作" }}
      {...(testId && { testId })}
    />
  );
}
