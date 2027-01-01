import { Notice, PreviewFrame } from "@fukuemon/ui";
import { useEffect, useLayoutEffect, useRef } from "react";

import {
  useRestart,
  useRuntime,
  useScreenTimedOut,
  useServerStartup,
  useStartup,
} from "../state/useRuntimeContext";
import {
  PREVIEW_BAR_MARKS,
  PREVIEW_BAR_TEST_IDS,
  PREVIEW_TIMEOUT_MESSAGE,
  URL_PREPARING,
  bootFailureMessage,
  waitingServerLabel,
} from "../session/messages.logic";
import { readFailureStore } from "../state/run-notice.adapter";
import { useStore } from "../../../shared/store/useStore";
import { PortFrame } from "./PortFrame.container";
import { formatPreviewUrl } from "./preview-url.logic";
import { StartupMessage } from "./StartupMessage.view";
import { usePreviewPorts } from "./usePreviewPorts";
import styles from "./PreviewPane.module.css";

/**
 * プレビューのペイン。選んだポートのページを iframe で出し、欄に `localhost:<ポート><パス>` の形で URL を出す。
 * 起動のコマンドを実行してから画面が出るまでは、iframe の上に起動の段階か失敗を重ね、欄と再読み込みを使えなくする。
 * 起動のコマンドが待ち受けないまま上限を過ぎ、前からあるサーバーの画面があるときは、重ねるのをやめる。
 * 選んでいないポートの iframe も、Activity で隠して残す。ポートを切り替えても、ページの状態が消えないためである。
 * 読み込まれないポートは、そのポートを選んだときにだけ理由を出し、ほかのポートの iframe は残す。
 */
export function PreviewPane() {
  const { reason } = useRuntime();
  const startup = useStartup();
  const readFailure = useStore(readFailureStore);
  const { screenShown, uncovered, failure, previousPorts, restoredPort, commandListening } =
    useServerStartup();
  const onScreenTimedOut = useScreenTimedOut();
  const { onRestart, busy, isBusy } = useRestart();
  const urlInput = useRef<HTMLInputElement>(null);
  /** キーボードで再起動を押した後、URL の欄へ戻すのを待っている間は true である。 */
  const returnFocus = useRef(false);
  useEffect(() => {
    const forget = () => {
      if (!returnFocus.current) return;
      // constraint: 起動し直しの間と、ペインが隠れている間に移したフォーカスは、再び表示するときの位置で判断する。busy は、ペインを再び表示する前に false になる
      // constraint: 隠れている間は描き直しが確定せず、描いた時点の busy は古いので、呼んだ時点の値を読む
      if (isBusy() || !urlInput.current?.checkVisibility()) return;
      returnFocus.current = false;
    };
    document.addEventListener("focusin", forget);
    return () => document.removeEventListener("focusin", forget);
  }, [isBusy]);
  // constraint: 単独のページは起動し直す間、ペインを Suspense が隠し、フォーカスが body に落ちる。layout effect は再び表示するときに走り、エディタが描いた後のフレームでフォーカスを置くより先になる
  useLayoutEffect(() => {
    if (!returnFocus.current) return;
    returnFocus.current = false;
    const focused = document.activeElement;
    if (focused === null || focused === document.body) urlInput.current?.focus();
  }, []);
  const { ports, active, activeTimedOut, viewOf, open, onTimeout, navigate } =
    usePreviewPorts(restoredPort);

  const bootFailure = reason === "failed" || reason === "timeout" ? reason : undefined;
  const unsupported = reason !== undefined && bootFailure === undefined;
  const awaiting = reason === undefined && startup.kind === "started" && !screenShown && !uncovered;
  const serverFailure = awaiting ? failure : undefined;
  // constraint: 起動のコマンドが待ち受けていない間の時間切れは、ほかのサーバーのものなので、段階の表示を消さない
  const stageTimedOut = activeTimedOut && (serverFailure !== undefined || commandListening);
  // constraint: 失敗の表示は、時間切れになっても残す
  const covering = awaiting && (serverFailure !== undefined || !stageTimedOut);
  const locked = awaiting && !stageTimedOut;
  const waiting = reason === undefined && active === undefined && startup.kind !== "started";
  const preparing = startup.kind === "installing" || (locked && serverFailure === undefined);
  const usable = reason === undefined && !locked ? active : undefined;
  const message = (
    <StartupMessage
      bootFailure={bootFailure}
      isBootFailureRead={readFailure === "boot"}
      listening={ports.some((port) => !previousPorts.has(port.port))}
      busy={busy}
      onRestart={
        onRestart &&
        ((byKeyboard) => {
          // constraint: マウスで押したボタンから移すと、欄にフォーカスの罫が出て見た目が変わる
          if (byKeyboard) urlInput.current?.focus();
          // constraint: 上の focus() が出す focusin で消えないよう、後で付ける
          returnFocus.current = byKeyboard;
          onRestart();
        })
      }
      serverFailure={serverFailure}
      startup={startup}
    />
  );
  return (
    <PreviewFrame
      onNavigate={usable && navigate}
      onReload={usable && (() => open(usable, viewOf(usable).path))}
      state={
        unsupported
          ? { kind: "error", title: "プレビューを開けません", message: bootFailureMessage(reason) }
          : reason === undefined && active === undefined && !waiting && !covering
            ? { kind: "loading", label: waitingServerLabel(startup) }
            : undefined
      }
      // constraint: 起動中と実行待ちの案内には、プレビューの testid と目印を付けない。E2E のモックでも、待ち受けた後だけプレビューがある
      testIds={{
        ...PREVIEW_BAR_TEST_IDS,
        frame: active === undefined ? undefined : "playground-code-preview",
      }}
      marks={{
        ...PREVIEW_BAR_MARKS,
        frame: active === undefined ? undefined : { "data-element": "プレビュー" },
      }}
      url={usable ? formatPreviewUrl({ port: usable.port, path: viewOf(usable).path }) : ""}
      urlPlaceholder={reason === undefined && preparing ? URL_PREPARING : undefined}
      urlRef={urlInput}
    >
      {(waiting || bootFailure !== undefined) && message}
      {covering && <div className={styles["cover"]}>{message}</div>}
      {activeTimedOut && !covering && (
        <div className={styles["timeout"]}>
          <Notice isAlert title="プレビューを開けません" tone="danger">
            {PREVIEW_TIMEOUT_MESSAGE}
          </Notice>
        </div>
      )}
      {ports.map((port) => (
        <PortFrame
          countsWhileHidden={!previousPorts.has(port.port)}
          generation={viewOf(port).generation}
          isCovered={covering}
          isVisible={port === active && !activeTimedOut}
          key={port.port}
          onTimeout={(timedOutPort) => {
            onTimeout(timedOutPort);
            onScreenTimedOut?.(timedOutPort.port);
          }}
          path={viewOf(port).path}
          port={port}
        />
      ))}
    </PreviewFrame>
  );
}
