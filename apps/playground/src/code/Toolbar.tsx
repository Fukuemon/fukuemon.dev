import { Button, ConfirmDialog, HelpButton, Notice } from "@fukuemon/ui";
import {
  type ReactNode,
  type Ref,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
} from "react";

import type { Store } from "@fukuemon/node-runtime";

import {
  INSTALL_FAILED_MESSAGE,
  INSTALL_FAILED_TITLE,
  SAVE_HELP_LINES,
  resetConfirmMessage,
  saveStatusLabel,
} from "./messages";
import type { NodeSession, Startup } from "./session";

const useStore = <T,>(store: Store<T>) => useSyncExternalStore(store.subscribe, store.getSnapshot);

/**
 * ヘッダと知らせの並びのクラス。狭い配置では、ページのヘッダを地の上に置き、面と罫を付けない。
 * 広い配置では、ペインと同じ面の帯にし、下に罫を引く（apps/playground/DesignDoc.md）。
 */
const BAND_CLASS = {
  narrow: {
    root: "flex flex-col gap-2",
    header: "flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-2 px-1.5",
    notices: "flex flex-col gap-2 px-1 empty:hidden",
  },
  wide: {
    root: "flex flex-col",
    header:
      "flex min-h-10 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-border bg-surface-pane px-3 py-1",
    notices: "flex flex-col gap-2 border-b border-border bg-surface-pane px-3 py-2 empty:hidden",
  },
} as const;

/** 実行環境を起動できなかったときは true を返す。起動を待つ間と起動し直す間は false である。 */
const useBootFailed = (session: NodeSession) => {
  const runtime = useStore(session.runtime);
  const [failed, setFailed] = useState<Promise<unknown>>();
  useEffect(() => {
    let live = true;
    void runtime.then((result) => {
      if (live && result.kind === "unavailable") setFailed(runtime);
    });
    return () => {
      live = false;
    };
  }, [runtime]);
  return failed === runtime;
};

/** 実行のボタンを押せるか。自動で実行した npm install が成功して終わった後だけ押せる (ADR-0006)。 */
const canRun = (startup: Startup) => startup.kind === "waiting-run" || startup.kind === "started";

/**
 * ペインの上に置く、初期の状態に戻す、実行のボタンと、保存の状態の案内。
 * 「実行環境を起動し直す」は、広い配置では下のパネルのタブの並びに置き、狭い配置ではここに置く。
 * 埋め込みのときは、ページのヘッダの代わりのツールバーとして出す。
 */
export function Toolbar({
  session,
  title,
  embedded,
  narrow,
}: {
  session: NodeSession;
  title?: ReactNode;
  embedded: boolean;
  /** 狭い配置のときは true にする。「実行環境を起動し直す」をここに置き、npm install の失敗をエディタの上にも出す。 */
  narrow: boolean;
}) {
  const busy = useStore(session.busy);
  const startup = useStore(session.startup);
  const hasSaved = useStore(session.hasSaved);
  const versionChanged = useStore(session.versionChanged);
  const saveFailed = useStore(session.saveFailed);
  const overLimit = useStore(session.overLimit);
  const commandFailed = useStore(session.commandFailed);
  const restartReadFailed = useStore(session.restartReadFailed);
  const bootFailed = useBootFailed(session);
  const [running, startRunning] = useTransition();
  const [confirming, setConfirming] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetFailed, setResetFailed] = useState(false);
  const focusAfterReset = useRef(false);
  const restartRef = useRef<HTMLButtonElement>(null);
  const runRef = useRef<HTMLButtonElement>(null);

  // constraint: 戻すと「初期の状態に戻す」が消え、閉じた <dialog> はフォーカスを body に落とすので、<dialog> が閉じた後の描画で移す
  useEffect(() => {
    if (!focusAfterReset.current || confirming) return;
    focusAfterReset.current = false;
    (restartRef.current ?? runRef.current)?.focus();
  }, [confirming]);

  const run = () => {
    // 失敗は、session の commandFailed で出す
    startRunning(() => session.run().catch(() => undefined));
  };

  // 戻し終えるまで確認のダイアログを閉じない。戻せなかったときは、<dialog> がフォーカスを「初期の状態に戻す」へ戻す
  const reset = () => {
    setResetting(true);
    setResetFailed(false);
    session
      .reset()
      .then(() => {
        focusAfterReset.current = true;
      })
      .catch((error: unknown) => {
        console.error("初期の状態に戻せない", error);
        setResetFailed(true);
      })
      .finally(() => {
        setResetting(false);
        setConfirming(false);
      });
  };

  const band = BAND_CLASS[narrow ? "narrow" : "wide"];
  return (
    <div className={band.root}>
      <header
        className={band.header}
        data-testid={embedded ? "playground-code-toolbar" : undefined}
      >
        <div className="min-w-0">{title}</div>
        {/* 主のボタンを右端に固定する。保存した後に出るボタンを左に足し、押そうとしたボタンが動かないようにする */}
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
          {hasSaved && (
            <Button
              data-testid="playground-code-reset"
              disabled={busy || running}
              onClick={() => setConfirming(true)}
              size="XS"
              variant="secondary"
            >
              初期の状態に戻す
            </Button>
          )}
          {!bootFailed && (
            <span className="flex items-center gap-1">
              <output
                className="text-body-compact text-text-secondary"
                data-testid="playground-code-save-status"
              >
                {saveStatusLabel({
                  canSave: session.canSave,
                  installing: startup.kind === "installing",
                  overLimit,
                  saveFailed,
                })}
              </output>
              {/* 狭い配置では、保存の状態のヘルプを「…」のメニューに置く */}
              {!narrow && (
                <HelpButton
                  density="compact"
                  label="保存の状態について"
                  testIds={{ button: "playground-code-help", panel: "playground-code-help-text" }}
                >
                  <ul className="flex flex-col gap-1">
                    {SAVE_HELP_LINES.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                </HelpButton>
              )}
            </span>
          )}
          {narrow && <RestartButton ref={restartRef} session={session} />}
          <Button
            data-testid="playground-code-run"
            disabled={busy || !canRun(startup)}
            isLoading={running}
            onClick={run}
            ref={runRef}
            size="XS"
          >
            実行
          </Button>
        </div>
      </header>
      <div className={band.notices}>
        {narrow && startup.kind === "install-failed" && (
          <Notice density="compact" isAlert title={INSTALL_FAILED_TITLE} tone="danger">
            {INSTALL_FAILED_MESSAGE}
          </Notice>
        )}
        {versionChanged && (
          <Notice density="compact" title="記事の初期ファイルが変わりました">
            前に保存したファイルを開いています。記事の新しいファイルで始めるときは、「初期の状態に戻す」を押してください。
          </Notice>
        )}
        {restartReadFailed && (
          <Notice
            density="compact"
            isAlert
            title="作業ディレクトリを読めませんでした"
            tone="warning"
          >
            直前に変えたファイルは、起動し直した実行環境に無いことがあります。ファイルを確かめてから、続けてください。
          </Notice>
        )}
        {commandFailed && (
          <Notice
            density="compact"
            isAlert
            title="起動のコマンドを実行できませんでした"
            tone="danger"
          >
            実行環境が止まっているおそれがあります。「実行環境を起動し直す」を押してから、もう一度実行してください。
          </Notice>
        )}
        {resetFailed && (
          <Notice density="compact" isAlert title="初期の状態に戻せませんでした" tone="danger">
            保存したファイルを消せませんでした。ファイルは前のままです。
          </Notice>
        )}
      </div>
      <ConfirmDialog
        confirmLabel="初期の状態に戻す"
        isConfirming={resetting}
        isOpen={confirming}
        onCancel={() => setConfirming(false)}
        onConfirm={reset}
        title="初期の状態に戻しますか"
      >
        <span className="flex flex-col gap-2">
          <span>{resetConfirmMessage(session.project.database === true)}</span>
          <span className="text-danger">この操作は取り消せません。</span>
        </span>
      </ConfirmDialog>
    </div>
  );
}

/** Node の実行環境を起動し直すボタン。起動し直すと、今のファイルで npm install をやり直す。 */
export function RestartButton({
  session,
  ref,
}: {
  session: NodeSession;
  ref?: Ref<HTMLButtonElement>;
}) {
  const busy = useStore(session.busy);
  return (
    <Button
      data-testid="playground-code-restart"
      disabled={busy}
      isLoading={busy}
      onClick={() => void session.restart()}
      ref={ref}
      size="XS"
      variant="secondary"
    >
      実行環境を起動し直す
    </Button>
  );
}
