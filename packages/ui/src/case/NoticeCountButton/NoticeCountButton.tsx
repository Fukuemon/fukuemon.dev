import { clsx } from "clsx";
import { type MouseEvent, type ReactElement, useCallback, useRef } from "react";

import { NOTICE_TONE_LABEL, NoticeIcon, type NoticeKind } from "../../base/Toast/NoticeIcon";
import {
  type NoticeItem,
  countNoticesByKind,
  sortNoticesByKind,
} from "../ToastProvider/notice-types";
import { useNoticeCenter } from "../ToastProvider/ToastProvider";
import styles from "./NoticeCountButton.module.css";

/** 「今の状態」の件数を出すボタンの props。省いた値は `ToastProvider` から取る。 */
export type NoticeCountButtonProps = {
  /** 表示する「今の状態」。省くと `ToastProvider` の状態を使う。`items` を渡すときは `onClick` も渡す。 */
  items?: readonly NoticeItem[] | undefined;
  /** 「お知らせ」の面が開いているか。省くと `ToastProvider` の状態を使う。 */
  isOpen?: boolean | undefined;
  /** 開く「お知らせ」の面の DOM ID。省くと `ToastProvider` の ID を使う。 */
  panelId?: string | undefined;
  /** ボタンを押したときの処理。省くと `ToastProvider` の面を開閉する。 */
  onClick?: ((event: MouseEvent<HTMLButtonElement>) => void) | undefined;
  /** ボタンの補足説明（`title` 属性）。 */
  tooltip?: string | undefined;
  /** ボタンの `data-testid`。 */
  testId?: string | undefined;
  /** 状態の行に置かず、内容の上に浮かべるときは true にする。影が付く。位置は使う側が決める。 */
  isFloating?: boolean | undefined;
};

const ICON_SIZE_PX = 16;

const iconToneClass: Readonly<Record<NoticeKind, string | undefined>> = {
  danger: styles["iconDanger"],
  warning: styles["iconWarning"],
  info: styles["iconInfo"],
};

/**
 * 通知の件数ボタン。下端の状態の行に置くか、内容の上に浮かべる（packages/ui/adr/floating-toast-and-anchored-notice.md）。
 * 1 件のときは短い名前を、2 件以上のときは失敗・注意・お知らせの順に件数を並べる。0 件のときは何も出さない。
 * 見た目は高さ 24px のカプセル形にし、タッチ端末では押せる領域を 44px 以上に広げる。
 *
 * @param props - 通知の一覧、開閉状態、クリック処理、テスト ID、浮かべるかの指定
 * @returns 件数のボタン要素、または 0 件のときは `null`
 *
 * @example
 * ```tsx
 * <NoticeCountButton />
 * ```
 */
export function NoticeCountButton({
  items: itemsProp,
  isOpen: isOpenProp,
  panelId: panelIdProp,
  onClick,
  tooltip = "お知らせを開く",
  testId,
  isFloating = false,
}: NoticeCountButtonProps): ReactElement | null {
  const center = useNoticeCenter();
  const buttonRef = useRef<HTMLButtonElement | null>(null);

  const ownItemCount = itemsProp?.length;
  const setRef = useCallback(
    (node: HTMLButtonElement | null) => {
      buttonRef.current = node;
      center?.registerCountButton(node, ownItemCount);
    },
    [center, ownItemCount],
  );

  const items = itemsProp !== undefined ? sortNoticesByKind(itemsProp) : (center?.items ?? []);
  const isOpen = isOpenProp ?? center?.isPanelOpen ?? false;
  const panelId = panelIdProp ?? center?.panelId;

  if (items.length === 0) return null;

  const first = items[0];
  if (first === undefined) return null;

  const counts = countNoticesByKind(items);
  const highestKind = first.kind;

  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (onClick !== undefined) onClick(event);
    else center?.togglePanel(buttonRef.current);
  };

  return (
    <button
      aria-controls={isOpen ? panelId : undefined}
      aria-expanded={isOpen}
      aria-haspopup="dialog"
      className={clsx(
        styles["button"],
        highestKind === "danger" && styles["danger"],
        isFloating && styles["floating"],
      )}
      data-focus-ring="outer"
      data-notice-highest-kind={highestKind}
      data-testid={testId}
      onClick={handleClick}
      ref={setRef}
      title={tooltip}
      type="button"
    >
      {items.length === 1 ? (
        <span className={styles["group"]}>
          <NoticeIcon
            className={clsx(styles["icon"], iconToneClass[first.kind])}
            size={ICON_SIZE_PX}
            tone={first.kind}
          />
          <span className={styles["srOnly"]}>{NOTICE_TONE_LABEL[first.kind]}: </span>
          <span>{first.label}</span>
        </span>
      ) : (
        counts.map(({ kind, count }, index) => (
          <span className={styles["group"]} key={kind}>
            {index > 0 && <span className={styles["srOnly"]}> </span>}
            <NoticeIcon
              className={clsx(styles["icon"], iconToneClass[kind])}
              size={ICON_SIZE_PX}
              tone={kind}
            />
            <span>{`${NOTICE_TONE_LABEL[kind]} ${count}`}</span>
          </span>
        ))
      )}
    </button>
  );
}
