import {
  type ReactElement,
  type ReactNode,
  createContext,
  use,
  useCallback,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  type LiveAnnouncement,
  LiveRegion,
  type LiveUrgency,
} from "../../base/LiveRegion/LiveRegion";
import { Toast, type ToastTone } from "../../base/Toast/Toast";
import styles from "./ToastProvider.module.css";

/** `show` に渡す知らせ。urgency は読み上げの緊急度で、失敗は alert、それ以外は status にする。 */
export type ToastOptions = {
  title: string;
  message?: string | undefined;
  tone?: ToastTone | undefined;
  urgency: LiveUrgency;
  /** 知らせの枠を囲む要素の `data-testid`。 */
  testId?: string | undefined;
};

/** `useToast` が返す操作。 */
export type ToastApi = {
  /**
   * 知らせを出して読み上げる。既に出ている知らせは、新しい知らせに差し替える。フォーカスは移さない。
   * 返す関数は、出した知らせがまだ出ているときだけ消す。差し替えた後の知らせは消さない。
   */
  show: (options: ToastOptions) => () => void;
  /**
   * 出ている知らせを消す。次の操作が確定して、知らせが要らなくなったときに呼ぶ。
   * フォーカスが知らせの中にあったときだけ、知らせを出したときにフォーカスがあった要素へ戻す。
   * 読み上げの文言は消さない。`announce` で読み上げた状態のバッジの文言を、知らせを消すときに一緒に消さないためである。
   */
  dismiss: () => void;
  /** 知らせを出さずに読み上げだけを行う。状態のバッジが変わったときに使う。 */
  announce: (text: string, urgency: LiveUrgency) => void;
};

type ShownToast = { id: number; options: ToastOptions };

type ToastControl = ToastApi & {
  /** 知らせを隠す数を 1 つ増やし、戻す関数を返す。詳細の面を開いている間、知らせを重ねないために使う。 */
  retreat: () => () => void;
};

type ToastState = {
  toast: ShownToast | undefined;
  isRetreated: boolean;
  closeByUser: () => void;
};

const ControlContext = createContext<ToastControl | undefined>(undefined);
/** 戻す先の要素が画面にあり、押せるときだけフォーカスを移す。 */
const focusIfAvailable = (target: HTMLElement | null) => {
  if (
    target !== null &&
    target.isConnected &&
    target !== document.body &&
    !target.matches(":disabled, [aria-disabled='true']")
  ) {
    target.focus();
  }
};

const StateContext = createContext<ToastState | undefined>(undefined);

export type ToastProviderProps = {
  children: ReactNode;
};

/**
 * 知らせ（`Toast`）を 1 件だけ持ち、読み上げの `LiveRegion` を常に置く。コードを動かす画面の全体を囲む。
 * 知らせは、閉じるボタンか `dismiss` で消すまで残し、時間では消さない。
 * `AnchoredStatusBadge` の詳細が開いている間は、知らせを隠して残し、全ての詳細が閉じたら出し直す。
 * 閉じるボタンで消したときは、知らせを出したときにフォーカスがあった要素へ、まだ画面にあって押せればフォーカスを戻す。
 * 知らせを差し替えても枠を作り直さないので、閉じるボタンにあったフォーカスは新しい知らせの閉じるボタンに残る。
 * 知らせを消しても読み上げの文言は残し、次の読み上げで差し替える。
 */
export function ToastProvider({ children }: ToastProviderProps): ReactElement {
  const [toast, setToast] = useState<ShownToast | undefined>(undefined);
  const [announcement, setAnnouncement] = useState<LiveAnnouncement | undefined>(undefined);
  const [retreatCount, setRetreatCount] = useState(0);
  const nextId = useRef(0);
  const origin = useRef<HTMLElement | null>(null);

  const shownId = useRef<number | undefined>(undefined);

  const announce = useCallback((text: string, urgency: LiveUrgency) => {
    nextId.current += 1;
    setAnnouncement({ id: nextId.current, text, urgency });
  }, []);

  const dismiss = useCallback(() => {
    const active = document.activeElement;
    const hasFocusInToast =
      active instanceof HTMLElement && active.closest("[data-toast-viewport]") !== null;
    const target = origin.current;
    shownId.current = undefined;
    setToast(undefined);
    origin.current = null;
    if (hasFocusInToast) focusIfAvailable(target);
  }, []);

  const show = useCallback(
    (options: ToastOptions) => {
      const active = document.activeElement;
      if (active instanceof HTMLElement && !active.closest("[data-toast-viewport]")) {
        origin.current = active;
      }
      nextId.current += 1;
      const id = nextId.current;
      shownId.current = id;
      setToast({ id, options });
      announce(
        options.message === undefined ? options.title : `${options.title} ${options.message}`,
        options.urgency,
      );
      return () => {
        if (shownId.current === id) dismiss();
      };
    },
    [announce, dismiss],
  );

  const closeByUser = useCallback(() => {
    const target = origin.current;
    dismiss();
    focusIfAvailable(target);
  }, [dismiss]);

  const retreat = useCallback(() => {
    setRetreatCount((count) => count + 1);
    let isReleased = false;
    return () => {
      if (isReleased) return;
      isReleased = true;
      setRetreatCount((count) => count - 1);
    };
  }, []);

  const control = useMemo<ToastControl>(
    () => ({ show, dismiss, announce, retreat }),
    [show, dismiss, announce, retreat],
  );
  const state = useMemo<ToastState>(
    () => ({ toast, isRetreated: retreatCount > 0, closeByUser }),
    [toast, retreatCount, closeByUser],
  );

  return (
    <ControlContext value={control}>
      <StateContext value={state}>
        {children}
        <LiveRegion announcement={announcement} />
      </StateContext>
    </ControlContext>
  );
}

/** 知らせを出す操作を返す。`ToastProvider` の外で呼ぶと例外を投げる。 */
export function useToast(): ToastApi {
  const control = use(ControlContext);
  if (control === undefined) throw new Error("useToast は ToastProvider の中で呼ぶ");
  return control;
}

/** 詳細の面を開いている間に知らせを隠す関数を返す。`ToastProvider` の外では undefined を返す。 */
export function useToastRetreat(): (() => () => void) | undefined {
  return use(ControlContext)?.retreat;
}

export type ToastViewportProps = {
  /** 知らせの枠と閉じるボタンの `data-testid`。 */
  testIds?: { toast: string; close: string } | undefined;
};

/**
 * 知らせを出す場所。ペインの操作帯のすぐ下から始まる、`relative` の入れ物の中に置く。
 * 1 つの `ToastProvider` の中に 1 つだけ置く。2 つ置くと、同じ知らせを 2 か所に出す。
 * 入れ物の左右に 8px を空けた幅が 36rem 以上なら右に寄せて 24rem の幅にし、狭ければその幅いっぱいに出す。
 * 画面の幅ではなく入れ物の幅で決めるので、記事に埋め込んだ 640px の枠でも右に寄せ、分けたペインの境の罫をまたがない。
 */
export function ToastViewport({ testIds }: ToastViewportProps): ReactElement | null {
  const state = use(StateContext);
  if (state === undefined) throw new Error("ToastViewport は ToastProvider の中に置く");
  const { toast, isRetreated, closeByUser } = state;
  if (toast === undefined || isRetreated) return null;
  return (
    <div className={styles["viewport"]} data-toast-viewport="">
      <div className={styles["toast"]} data-testid={toast.options.testId}>
        <Toast
          message={toast.options.message}
          onClose={closeByUser}
          testIds={testIds}
          title={toast.options.title}
          tone={toast.options.tone}
        />
      </div>
    </div>
  );
}
