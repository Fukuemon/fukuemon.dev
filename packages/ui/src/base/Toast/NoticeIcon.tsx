import type { ReactElement } from "react";

/** 通知の 4 種類。失敗・注意・お知らせ・完了。 */
export type ToastTone = "info" | "success" | "warning" | "danger";

/** 件数や「お知らせ」の面に残す 3 種類。完了は含めない。 */
export type NoticeKind = "danger" | "warning" | "info";

/** 件数と一覧の並び順（失敗、注意、お知らせ）。 */
export const NOTICE_KIND_ORDER: readonly NoticeKind[] = ["danger", "warning", "info"];

/** 種類を読み上げる・見出しに出す日本語の名前。 */
export const NOTICE_TONE_LABEL: Readonly<Record<ToastTone, string>> = {
  danger: "失敗",
  warning: "注意",
  info: "お知らせ",
  success: "完了",
};

/** NoticeIcon の props。印は読み上げから外すので、種類は呼ぶ側が文字でも伝える。 */
export type NoticeIconProps = {
  /** 通知の種類。種類ごとに異なる図形で描く。 */
  tone: ToastTone;
  /** アイコンの縦横サイズ（px）。 */
  size?: number | undefined;
  /** 追加のクラス名。 */
  className?: string | undefined;
};

/**
 * 通知の種類を色だけでなく形で伝えるアイコン。
 * 失敗は丸とバツ、注意は三角と感嘆符、お知らせは丸と i、完了はチェックマークで描き分ける。
 *
 * @param props - 種類、サイズ、クラス名
 * @returns 読み上げから除外された SVG 要素
 */
export function NoticeIcon({ tone, size = 20, className }: NoticeIconProps): ReactElement {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      height={size}
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.8"
      viewBox="0 0 24 24"
      width={size}
    >
      {tone === "danger" && (
        <>
          <circle cx="12" cy="12" r="8.5" />
          <path d="M9 9l6 6M15 9l-6 6" />
        </>
      )}
      {tone === "warning" && (
        <>
          <path d="M12 3.8 21 19.5H3z" />
          <path d="M12 10v4.5M12 17.2h.01" />
        </>
      )}
      {tone === "info" && (
        <>
          <circle cx="12" cy="12" r="8.5" />
          <path d="M12 11.2v5M12 8h.01" />
        </>
      )}
      {tone === "success" && <path d="M5 12.5l4.7 4.7L19.5 7.3" />}
    </svg>
  );
}
