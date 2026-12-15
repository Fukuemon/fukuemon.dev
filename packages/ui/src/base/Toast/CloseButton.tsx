import type { ReactElement } from "react";

type CloseButtonProps = {
  label: string;
  onClick: () => void;
  testId?: string | undefined;
};

/**
 * 重なる面（`surface-raised`）の右上に置く、28px の閉じるボタン。`Toast` と `AnchoredStatusBadge` の詳細が使う。
 * 触る端末（pointer: coarse）では、見た目を 32px にし、押せる領域を見た目の外まで 44px に広げる。
 */
export function CloseButton({ label, onClick, testId }: CloseButtonProps): ReactElement {
  return (
    <button
      aria-label={label}
      className="relative inline-grid size-7 shrink-0 cursor-pointer place-items-center rounded-control text-text hover:bg-surface-raised-subtle focus-visible:focus-ring pointer-coarse:size-8 pointer-coarse:after:absolute pointer-coarse:after:-inset-1.5"
      data-testid={testId}
      onClick={onClick}
      type="button"
    >
      <svg aria-hidden="true" height="16" viewBox="0 0 16 16" width="16">
        <path
          d="M4 4l8 8M12 4l-8 8"
          fill="none"
          stroke="currentColor"
          strokeLinecap="round"
          strokeWidth="1.5"
        />
      </svg>
    </button>
  );
}
