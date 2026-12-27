import {
  type ReactElement,
  type ReactNode,
  createContext,
  use,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { type LiveAnnouncement, LiveRegion, type LiveUrgency } from "./LiveRegion";

type RoutedAnnouncement = LiveAnnouncement & {
  target: symbol | null;
};

/** モーダル内の読み上げの領域へ、最新の文言を中継する受け口。 */
export type LiveRegionHost = {
  /** 開いているモーダルを登録し、解除の関数を返す。登録と解除だけでは文言を流し直さない。 */
  registerModal: (id: symbol) => () => void;
  /** 今読み上げる文言と、それぞれの送り先のモーダル。 */
  announcements: readonly RoutedAnnouncement[];
};

const LiveRegionHostContext = createContext<LiveRegionHost | undefined>(undefined);

/**
 * 読み上げの送り先（開いている中で一番手前のモーダル、無ければ外）を管理する。
 * モーダルの開閉だけでは前に読んだ文言を流し直さず、開閉の後に出た新しい文言だけをその時点の送り先へ渡す。
 * 同じ描画で届いた文は全て渡し、文、緊急度、送り先が同じものは 1 件にする。
 *
 * @returns 読み上げを行う `announce`、モーダルへ渡す `host`、モーダル外の `LiveRegion` に渡す `outerAnnouncement`。
 * @example
 * const { announce, host, outerAnnouncement } = useLiveRegionHost();
 */
export function useLiveRegionHost(): {
  announce: (text: string, urgency: LiveUrgency) => void;
  host: LiveRegionHost;
  outerAnnouncement: readonly LiveAnnouncement[];
} {
  const [announcements, setAnnouncements] = useState<readonly RoutedAnnouncement[]>([]);
  const pendingRef = useRef<readonly RoutedAnnouncement[]>([]);
  const stackRef = useRef<symbol[]>([]);
  const nextId = useRef(0);

  const registerModal = useCallback((id: symbol) => {
    stackRef.current = [...stackRef.current.filter((item) => item !== id), id];
    return () => {
      stackRef.current = stackRef.current.filter((item) => item !== id);
    };
  }, []);

  const announce = useCallback((text: string, urgency: LiveUrgency) => {
    const target = stackRef.current.at(-1) ?? null;
    const isQueued = pendingRef.current.some(
      (item) => item.text === text && item.urgency === urgency && item.target === target,
    );
    if (isQueued) return;
    nextId.current += 1;
    pendingRef.current = [...pendingRef.current, { id: nextId.current, text, urgency, target }];
    setAnnouncements(pendingRef.current);
  }, []);

  // constraint: 無条件に空にすると、StrictMode がマウントの effect を流し直すときに、描画前の文が消える
  useLayoutEffect(() => {
    if (pendingRef.current === announcements) pendingRef.current = [];
  }, [announcements]);

  const host = useMemo<LiveRegionHost>(
    () => ({ registerModal, announcements }),
    [registerModal, announcements],
  );
  const outerAnnouncement = announcements.filter((item) => item.target === null);

  return { announce, host, outerAnnouncement };
}

/**
 * モーダル内の `ModalLiveRegion` へ読み上げの中継の口を配る。
 *
 * @param props.host `useLiveRegionHost` が返す中継の口。
 * @param props.children 配下の子要素。
 * @returns 中継のコンテキストで包んだ要素。
 * @example
 * <LiveRegionHostProvider host={host}>{children}</LiveRegionHostProvider>
 */
export function LiveRegionHostProvider({
  host,
  children,
}: {
  host: LiveRegionHost;
  children: ReactNode;
}): ReactElement {
  return <LiveRegionHostContext value={host}>{children}</LiveRegionHostContext>;
}

/**
 * `<dialog>` の `showModal` の中に常設する読み上げの領域。
 * `LiveRegionHostProvider` の中にあるときだけ空の `LiveRegion` を先に置き、開いている中で一番手前のモーダルになった後に出た文言だけを受け取る。
 * `LiveRegionHostProvider` の外では何も描かず、例外も投げない。
 *
 * @param props.isOpen このモーダルが開いている間 true にする。
 * @returns 中継の配下では `LiveRegion`、外では null。
 * @example
 * <dialog><ModalLiveRegion isOpen={isOpen} /></dialog>
 */
export function ModalLiveRegion({ isOpen }: { isOpen: boolean }): ReactElement | null {
  const host = use(LiveRegionHostContext);
  const [id] = useState(() => Symbol("modal-live-region"));
  const registerModal = host?.registerModal;

  useLayoutEffect(() => {
    if (!isOpen || registerModal === undefined) return;
    return registerModal(id);
  }, [isOpen, registerModal, id]);

  if (host === undefined) return null;
  return <LiveRegion announcement={host.announcements.filter((item) => item.target === id)} />;
}
