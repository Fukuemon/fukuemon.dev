import type { OpenPort } from "@fukuemon/node-runtime";
import { Activity, useEffect, useEffectEvent, useRef } from "react";

import { PREVIEW_TIMEOUT_MS } from "../session/messages.logic";
import { openThroughRelay } from "./preview-relay.adapter";
import { watchPreviewLoad } from "./preview-timeout.adapter";
import { toAssignedUrl } from "./preview-url.logic";
import { useRuntime, useScreenShown } from "../state/useRuntimeContext";

type PortFrameProps = {
  port: OpenPort;
  /** 開くパス。割り当ての URL の origin と接頭辞に付ける。 */
  path: string;
  /** 再読み込みと、欄から開くたびに増やす。iframe を作り直す。 */
  generation: number;
  /** 起動の段階か失敗を上に重ねている間は true で、iframe にフォーカスと読み上げを渡さない。 */
  isCovered?: boolean;
  /** false のときは、iframe を Activity で隠す。 */
  isVisible: boolean;
  /** true のときは、iframe を隠している間も読み込みの上限を数える。 */
  countsWhileHidden?: boolean;
  /** iframe が PREVIEW_TIMEOUT_MS までに読み込まれないときに呼ぶ。 */
  onTimeout: (port: OpenPort) => void;
};

/**
 * 1 つのポートのプレビューの iframe。generation が替わるたびに作り直し、読み込みを PREVIEW_TIMEOUT_MS まで待つ。
 * iframe の窓は読み込みのたびに実行環境へ登録し、generation が替わるときと破棄するときに解除する。
 * iframe で中継のページ（relayUrl）を開いて URL を渡し、中継のページからの知らせで読み込みの完了とする。
 * 画面の遷移の要求が失敗した知らせは画面と数えず、覆っている間は読み込みの完了にもしない。
 */
export function PortFrame({
  port,
  path,
  generation,
  isVisible,
  isCovered = false,
  countsWhileHidden = false,
  onTimeout,
}: PortFrameProps) {
  const { runtime } = useRuntime();
  const onScreenShown = useScreenShown();
  // constraint: Activity で隠すと Effect が止まり、見せると動き直す。読み込んだ世代を持ち、見せ直したときに上限を数え直さない
  const loaded = useRef<number>(undefined);
  const disconnect = useRef<() => void>(undefined);
  // constraint: 知らせの受け口は iframe の onLoad の時点で作る。覆いは後で替わるので、知らせを受けた時点の値を読む
  const covered = useRef(isCovered);
  useEffect(() => {
    covered.current = isCovered;
  }, [isCovered]);
  // constraint: 解除の Effect は Activity の外に置く。隠したポートの iframe も動き続けるので、隠すときには解除しない
  useEffect(
    () => () => {
      disconnect.current?.();
      disconnect.current = undefined;
    },
    [generation],
  );
  const url = toAssignedUrl(port.url, path) ?? port.url;

  const connect = (frameWindow: Window | null) => {
    disconnect.current?.();
    disconnect.current = undefined;
    if (runtime === undefined || frameWindow === null) return;
    let failed = false;
    const detach = runtime.ports.attachPreview(port.port, frameWindow, () => {
      failed = true;
    });
    const stop = openThroughRelay(frameWindow, { relayUrl: port.relayUrl, url }, () => {
      if (!failed) {
        loaded.current = generation;
        onScreenShown?.(port.port);
        return;
      }
      failed = false;
      // constraint: 覆っている間の失敗は読み込みの完了にせず、時間切れを出す。覆っていないときは、失敗のページを見せたままにする
      if (!covered.current) loaded.current = generation;
    });
    disconnect.current = () => {
      stop();
      detach();
    };
  };

  const timeout = (
    <LoadTimeout
      generation={generation}
      loadedGeneration={() => loaded.current}
      onTimeout={() => onTimeout(port)}
    />
  );
  return (
    <>
      {countsWhileHidden && timeout}
      <Activity mode={isVisible ? "visible" : "hidden"}>
        {!countsWhileHidden && timeout}
        <iframe
          allow={port.allow}
          inert={isCovered}
          key={generation}
          onLoad={(event) => connect(event.currentTarget.contentWindow)}
          sandbox={port.sandbox}
          src={port.relayUrl}
          title={`${port.port} 番のプレビュー`}
        />
      </Activity>
    </>
  );
}

/** generation の iframe の読み込みを、PREVIEW_TIMEOUT_MS まで待つ。 */
function LoadTimeout({
  generation,
  loadedGeneration,
  onTimeout,
}: {
  generation: number;
  loadedGeneration: () => number | undefined;
  onTimeout: () => void;
}) {
  const timeout = useEffectEvent(onTimeout);
  const read = useEffectEvent(loadedGeneration);
  useEffect(
    () =>
      watchPreviewLoad(
        generation,
        () => read(),
        () => timeout(),
        PREVIEW_TIMEOUT_MS,
      ),
    [generation],
  );
  return null;
}
