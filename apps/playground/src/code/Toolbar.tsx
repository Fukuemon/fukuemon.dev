import {
  ActionMenu,
  type ActionMenuItem,
  Button,
  ConfirmDialog,
  HelpButton,
  Link,
  Notice,
} from "@fukuemon/ui";
import {
  type ReactNode,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
} from "react";

import type { Store } from "@fukuemon/node-runtime";

import {
  RELOAD_NOTICE_TITLE,
  RESET_DIALOG_TEST_IDS,
  SAVE_HELP_LINES,
  reloadNoticeMessage,
  resetConfirmMessage,
  saveStatusLabel,
} from "./messages";
import { INSTALL_FAILED_MESSAGE, INSTALL_FAILED_TITLE } from "../features/node-workspace/messages";
import { SampleMenu } from "./SampleMenu";
import { needsSwitchConfirm } from "./sample-switch";
import type { NodeSession } from "../features/node-workspace/session";
import type { Startup } from "../features/node-workspace/session-state";
import { SITE_ORIGIN } from "../data/project/project";

export const PLAYGROUND_LIST_URL = `${SITE_ORIGIN}/playground`;

/** 広い配置のページのヘッダで、題の左に置く、一覧へ戻るリンク。題と合わせて「プレイグラウンド / コードの実行環境」と読める形にする。 */
export function ListBackLink() {
  return (
    <span className="flex shrink-0 items-center gap-3 text-body-compact text-text-secondary">
      {/* Link の下の 4px の padding は hover の罫の場所なので外さず、包む span で打ち消して文字を帯の中央にそろえる（apps/playground/adr/flush-panes.md） */}
      <span className="-mb-1 flex">
        <Link data-testid="playground-code-header-list" href={PLAYGROUND_LIST_URL} isStandalone>
          プレイグラウンド
        </Link>
      </span>
      <span aria-hidden="true">/</span>
    </span>
  );
}

/** 狭い配置の「…」のメニューの、一覧を開く項目。ヘッダを 1 段に保つため、リンクをヘッダに置かずにメニューに入れる（apps/playground/adr/narrow-layout.md）。 */
export const listMenuItem: ActionMenuItem = {
  id: "list",
  label: "プレイグラウンドの一覧",
  onSelect: () => window.location.assign(PLAYGROUND_LIST_URL),
  testId: "playground-code-menu-list",
};

const useStore = <T,>(store: Store<T>) =>
  useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);

/**
 * ヘッダと知らせの並びのクラス。狭い配置では、ページのヘッダを地の上に置き、面と罫を付けず、1 段に収める。
 * 広い配置では、ペインと同じ面の帯にし、下に罫を引く（apps/playground/DesignDoc.md）。
 * 横に並ぶボタンは、触る端末で押せる領域が重ならないよう、見た目の間を 12px 空ける（apps/playground/adr/dense-text-and-targets.md）。
 */
export const BAND_CLASS = {
  narrow: {
    root: "flex flex-col gap-2",
    header: "flex min-h-11 items-center gap-2 px-3",
    name: "min-w-0 truncate text-label-compact font-semibold text-text",
    actions: "ml-auto flex shrink-0 items-center gap-2",
    notices: "flex flex-col gap-2 px-1 empty:hidden",
  },
  wide: {
    root: "flex flex-col",
    header:
      "flex min-h-pane-band flex-wrap items-center gap-x-3 gap-y-2 border-b border-border bg-surface-pane px-3 py-1",
    name: "min-w-0 truncate text-body-compact text-text-secondary",
    actions: "ml-auto flex shrink-0 items-center gap-3",
    notices: "flex flex-col gap-2 border-b border-border bg-surface-pane px-3 py-2 empty:hidden",
  },
} as const;

/** ヘルプの説明の面。HelpButton の compact の説明と同じ見た目にする。 */
const HELP_PANEL_CLASS =
  "absolute top-full right-0 z-20 mt-1 w-72 animate-fade-in rounded-control border border-border-field bg-surface-raised px-3 py-2 text-body-compact text-text shadow-raised focus-visible:focus-ring-inset";

/** 保存の状態のヘルプの説明。SQL だけの画面では、SQL の文を渡す。 */
export function SaveHelpLines({ lines = SAVE_HELP_LINES }: { lines?: readonly string[] }) {
  return (
    <ul className="flex flex-col gap-1">
      {lines.map((line) => (
        <li key={line}>{line}</li>
      ))}
    </ul>
  );
}

/** 実行のボタンを押せるか。自動で実行した npm install が成功して終わった後だけ押せる (apps/playground/adr/node-runtime-boot.md)。 */
const canRun = (startup: Startup) => startup.kind === "waiting-run" || startup.kind === "started";

/**
 * ペインの上に置く、プロジェクトの名前、初期の状態に戻す、保存の状態、実行のボタン。
 * 狭い配置では 1 段に収め、「実行環境を起動し直す」、保存の状態のヘルプ、「初期の状態に戻す」を「…」のメニューに入れる。
 * 広い配置では、「実行環境を起動し直す」を下のパネルのタブの並びに置く。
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
  /** 狭い配置のときは true にする。「…」のメニューを置き、npm install の失敗をエディタの上にも出す。 */
  narrow: boolean;
}) {
  const busy = useStore(session.busy);
  const startup = useStore(session.startup);
  const hasSaved = useStore(session.hasSaved);
  const versionChanged = useStore(session.versionChanged);
  const saveFailed = useStore(session.saveFailed);
  const overLimit = useStore(session.overLimit);
  const savePending = useStore(session.savePending);
  const commandFailed = useStore(session.commandFailed);
  const restartReadFailed = useStore(session.restartReadFailed);
  const bootFailed = useStore(session.bootFailed);
  const reloadNotice = useStore(session.reloadNotice);
  const [running, startRunning] = useTransition();
  const [confirming, setConfirming] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetFailed, setResetFailed] = useState(false);
  const focusAfterReset = useRef(false);
  const runRef = useRef<HTMLButtonElement>(null);

  // constraint: 広い配置では、戻すと「初期の状態に戻す」が消え、閉じた <dialog> はフォーカスを body に落とすので、<dialog> が閉じた後の描画で移す
  // 狭い配置では、ダイアログを開いた「…」が残るので、<dialog> が「…」へ戻すままにする
  useEffect(() => {
    if (!focusAfterReset.current || confirming) return;
    focusAfterReset.current = false;
    if (!narrow) runRef.current?.focus();
  }, [confirming, narrow]);

  const run = () => {
    // 失敗は、session の commandFailed で出す
    startRunning(() => session.run().catch(() => undefined));
  };

  // 戻し終えるまで確認のダイアログを閉じない。戻せなかったときは、<dialog> がフォーカスを開いた元（「初期の状態に戻す」か「…」）へ戻す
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
        {!embedded && !narrow && <ListBackLink />}
        {title}
        {!embedded && session.sample ? (
          <SampleMenu
            needsConfirm={needsSwitchConfirm({ overLimit, saveFailed, savePending })}
            projectName={session.projectName}
            sample={session.sample}
          />
        ) : (
          <span className={band.name}>{session.projectName}</span>
        )}
        {!narrow && hasSaved && (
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
        <div className={band.actions}>
          {!bootFailed && (
            <span className="flex items-center gap-3">
              <output
                className="text-body-compact whitespace-nowrap text-text-secondary"
                data-testid="playground-code-save-status"
              >
                {saveStatusLabel({
                  canSave: session.canSave,
                  installing: startup.kind === "installing",
                  overLimit,
                  saveFailed,
                })}
              </output>
              {!narrow && (
                <HelpButton
                  density="compact"
                  label="保存の状態について"
                  testIds={{ button: "playground-code-help", panel: "playground-code-help-text" }}
                >
                  <SaveHelpLines />
                </HelpButton>
              )}
            </span>
          )}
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
          {narrow && (
            <MenuWithHelp
              hasHelp={!bootFailed}
              items={[
                ...(embedded ? [] : [listMenuItem]),
                {
                  id: "restart",
                  label: "実行環境を起動し直す",
                  onSelect: () => void session.restart(),
                  isDisabled: busy,
                  testId: "playground-code-menu-restart",
                },
                ...(hasSaved
                  ? [
                      {
                        id: "reset",
                        label: "初期の状態に戻す",
                        onSelect: () => setConfirming(true),
                        isDanger: true,
                        isDisabled: busy || running,
                        testId: "playground-code-menu-reset",
                      },
                    ]
                  : []),
              ]}
            />
          )}
        </div>
      </header>
      <div className={band.notices}>
        {reloadNotice && (
          <div data-testid="playground-code-reload-notice">
            <Notice density="compact" title={RELOAD_NOTICE_TITLE} tone="warning">
              {reloadNoticeMessage(reloadNotice)}
            </Notice>
          </div>
        )}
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
        testIds={RESET_DIALOG_TEST_IDS}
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

/**
 * 狭い配置の「…」のメニュー。hasHelp のときは「保存の状態について」の項目を足し、選ぶと保存の状態のヘルプの説明を「…」の下に開く。
 * 説明は、外を押すか、フォーカスが「…」と説明の外へ出るか、「…」を押すと閉じる。Escape キーでは、閉じてフォーカスを「…」へ戻す。
 */
export function MenuWithHelp({
  items,
  hasHelp,
  helpLines,
}: {
  items: ActionMenuItem[];
  hasHelp: boolean;
  helpLines?: readonly string[];
}) {
  const rootRef = useRef<HTMLSpanElement>(null);
  const [isHelpOpen, setHelpOpen] = useState(false);

  useEffect(() => {
    const root = rootRef.current;
    if (!isHelpOpen || !root) return;
    const close = () => setHelpOpen(false);
    const onPointerDown = (event: PointerEvent) => {
      const panel = root.querySelector("[data-testid=playground-code-help-text]");
      if (!panel?.contains(event.target as Node)) close();
    };
    // constraint: Escape は、フォーカスが「…」か説明の中にあるときだけ扱う。エディタの補完と検索を閉じる Esc を横取りしない
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing) return;
      close();
      root.querySelector<HTMLElement>("[data-testid=playground-code-menu]")?.focus();
    };
    // キーボードで「…」を押してメニューを開くときも閉じる。開いたメニューが説明の下に隠れないようにする
    const onClick = (event: MouseEvent) => {
      const menuButton = root.querySelector("[data-testid=playground-code-menu]");
      if (menuButton?.contains(event.target as Node)) close();
    };
    const onFocusOut = (event: FocusEvent) => {
      if (!root.contains(event.relatedTarget as Node | null)) close();
    };
    document.addEventListener("pointerdown", onPointerDown);
    root.addEventListener("keydown", onKeyDown);
    root.addEventListener("focusout", onFocusOut);
    root.addEventListener("click", onClick);
    return () => {
      root.removeEventListener("click", onClick);
      document.removeEventListener("pointerdown", onPointerDown);
      root.removeEventListener("keydown", onKeyDown);
      root.removeEventListener("focusout", onFocusOut);
    };
  }, [isHelpOpen]);

  const help: ActionMenuItem = {
    id: "help",
    label: "保存の状態について",
    onSelect: () => setHelpOpen(true),
    testId: "playground-code-menu-help",
  };
  return (
    <span className="relative inline-flex" ref={rootRef}>
      <ActionMenu
        density="compact"
        items={hasHelp ? [...items, help] : items}
        label="メニュー"
        testId="playground-code-menu"
      />
      {isHelpOpen && hasHelp && (
        <div
          className={HELP_PANEL_CLASS}
          data-testid="playground-code-help-text"
          // constraint: 説明の文字を押したときに、フォーカスを説明へ移す。移らないと、フォーカスが body へ移り、focusout で説明が閉じ、Escape キーも届かない
          tabIndex={-1}
        >
          <SaveHelpLines {...(helpLines && { lines: helpLines })} />
        </div>
      )}
    </span>
  );
}

/** Node の実行環境を起動し直すボタン。起動し直すと、今のファイルで npm install をやり直す。 */
export function RestartButton({ session }: { session: NodeSession }) {
  const busy = useStore(session.busy);
  return (
    <Button
      data-testid="playground-code-restart"
      disabled={busy}
      isLoading={busy}
      onClick={() => void session.restart()}
      size="XS"
      variant="secondary"
    >
      実行環境を起動し直す
    </Button>
  );
}
