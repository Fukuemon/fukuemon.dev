import { type ThemeMenuProps, ThemeMenu } from "@fukuemon/ui";

/** ライトとダークを選ぶボタンとメニュー。まだ選んでいないときは「自動」を今の値にする。帯に置くときは `density` を `compact` にすると、項目を詰め、ボタンを 44×44px にする。 */
export function ThemeButton({ density }: { density?: ThemeMenuProps["density"] }) {
  return (
    <ThemeMenu
      {...(density && { density })}
      testId="playground-code-theme"
      {...(density === "compact" && { triggerSize: "large" })}
    />
  );
}
