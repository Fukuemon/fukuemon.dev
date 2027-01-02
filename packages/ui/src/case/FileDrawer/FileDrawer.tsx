import { type ReactNode, useEffect, useId, useRef } from "react";

import type { ElementMark } from "../../base/element-mark";
import { ModalLiveRegion } from "../../base/LiveRegion/LiveRegionScope";
import styles from "./FileDrawer.module.css";

/** 狭い画面でファイルの一覧を開くドロワーの props。開閉の状態は呼び出す側が持つ。 */
export type FileDrawerProps = {
  /** true の間、`showModal` で開く。 */
  isOpen: boolean;
  /** Esc のキー、閉じるボタン、外の薄い墨の面のクリックで閉じるときに呼ぶ。isOpen を false にするのは呼び出す側である。 */
  onClose: () => void;
  /** ドロワーの題（プロジェクトの名前）。`aria-labelledby` で名前にする。 */
  title: string;
  /** 題の下の補足。 */
  description?: string;
  /** 開いたときにフォーカスを移す要素の CSS のセレクタ。見つからなければ、ブラウザのデフォルトのとおり最初の押せる要素に移す。 */
  initialFocus?: string;
  /** ドロワーと閉じるボタンの `data-testid`。 */
  testIds?: { drawer: string; close: string };
  /** ドロワーと閉じるボタンの構成要素の目印。 */
  marks?: { drawer?: ElementMark | undefined; close?: ElementMark | undefined } | undefined;
  children: ReactNode;
};

/**
 * 狭い配置で、ファイルの木を画面の左から重ねて出すモーダルの面。`<dialog>` の `showModal` で開き、外を操作できなくする。
 * 面は横から滑らせず、濃度を上げて出す（packages/ui/adr/radius-shadow-and-stitch.md）。影を付けず、外を覆う薄い墨の面と右の縁の枠でペインと見分ける（packages/ui/design/components.md）。
 * 幅 48rem 未満では右の 2 つの角を丸め、上端の筆の線を出さない。
 * 閉じると、ブラウザが開く前にフォーカスのあった要素へフォーカスを戻す。
 *
 * @param props - 開閉の状態、題と中身
 * @returns `<dialog>` 要素。閉じている間も描き、isOpen に合わせて開閉する
 * @example
 * ```tsx
 * <FileDrawer isOpen={isOpen} onClose={close} title="プロジェクト">{tree}</FileDrawer>
 * ```
 */
export function FileDrawer({
  isOpen,
  onClose,
  title,
  description,
  initialFocus,
  testIds,
  marks,
  children,
}: FileDrawerProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const bodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    // constraint: キーボードを開くと面が低くなり、ブラウザは名前の欄を送り直さないので、高さが変わるたびに欄の行を見える位置へ送る
    const observer = new ResizeObserver(() => {
      const active = document.activeElement;
      if (active instanceof HTMLInputElement && body.contains(active)) {
        active.closest("li")?.scrollIntoView({ block: "nearest" });
        // constraint: 行が一覧の見える範囲より高いと、行の送りは上端を揃えるので、下の誤りの文を続けて送る
        const describedBy = active.getAttribute("aria-describedby");
        if (describedBy !== null) {
          document.getElementById(describedBy)?.scrollIntoView({ block: "nearest" });
        }
      }
    });
    observer.observe(body);
    // constraint: 名前の誤りの文が出ても body の大きさは変わらないので、欄の行の高さも見る
    const observeRow = ({ target }: FocusEvent) => {
      const row = target instanceof HTMLInputElement ? target.closest("li") : null;
      if (row) observer.observe(row);
    };
    body.addEventListener("focusin", observeRow);
    return () => {
      body.removeEventListener("focusin", observeRow);
      observer.disconnect();
    };
  }, []);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (isOpen && !dialog.open) {
      dialog.showModal();
      if (initialFocus !== undefined) dialog.querySelector<HTMLElement>(initialFocus)?.focus();
    }
    if (!isOpen && dialog.open) dialog.close();
  }, [isOpen, initialFocus]);

  return (
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- 外の面のクリックはマウスと指の便宜で、キーボードでは Esc のキーと閉じるボタンで閉じる
    <dialog
      aria-labelledby={titleId}
      data-testid={testIds?.drawer}
      {...marks?.drawer}
      className={styles["drawer"]}
      // Esc のキーでは、ブラウザが自分で閉じるのを止め、閉じるかを呼び出す側の isOpen に任せる
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        // 外の面のクリックは、dialog 自身へのクリックとして届く
        if (event.target === event.currentTarget) onClose();
      }}
      ref={ref}
    >
      <span aria-hidden="true" className={styles["stroke"]} />
      <div className={styles["header"]}>
        <div className={styles["heading"]}>
          <h2 className={styles["title"]} id={titleId}>
            {title}
          </h2>
          {description !== undefined && <p className={styles["description"]}>{description}</p>}
        </div>
        <button
          aria-label="閉じる"
          data-testid={testIds?.close}
          {...marks?.close}
          className={styles["close"]}
          data-focus-ring="inset"
          onClick={onClose}
          type="button"
        >
          <svg aria-hidden="true" height="20" viewBox="0 0 20 20" width="20">
            <path d="M5 5l10 10M15 5L5 15" fill="none" stroke="currentColor" strokeWidth="1.5" />
          </svg>
        </button>
      </div>
      <div className={styles["body"]} ref={bodyRef}>
        {children}
      </div>
      <ModalLiveRegion isOpen={isOpen} />
    </dialog>
  );
}
