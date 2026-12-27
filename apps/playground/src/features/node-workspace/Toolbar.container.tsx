import { Button, ConfirmDialog, HelpButton, Link } from "@fukuemon/ui";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";

import { SAMPLE_OPTIONS } from "../../domain/samples/samples";
import { saveStatusLabel } from "../../domain/project/labels";
import { needsSwitchConfirm } from "../../domain/project/sample-switch";
import {
  MIN_SUMMARY_COUNT,
  badgeItemKey,
  badgeMetricsSignature,
  estimateBadgesWidth,
  isBadgeDetailOpen,
  measureExpandedBadges,
  subscribeFontChanges,
} from "../../shared/notices/StateBadgeGroup";
import { BAND_CLASS } from "../../shared/page-header/band";
import bandStyles from "../../shared/page-header/band.module.css";
import { ListBackLink, listMenuItem } from "../../shared/page-header/ListBackLink";
import { MenuWithHelp } from "../../shared/page-header/MenuWithHelp";
import { SampleMenu } from "../../shared/page-header/SampleMenu";
import { SaveHelpLines } from "../../shared/page-header/SaveHelpLines";
import { RESET_DIALOG_MARKS, RESET_DIALOG_TEST_IDS } from "../../shared/page-header/test-ids";
import { SAVE_HELP_LINES, resetConfirmMessage } from "./messages.logic";
import type { NodeSession } from "./session.adapter";
import styles from "./Toolbar.module.css";
import {
  ToolbarNotices,
  saveAlertBadgeItem,
  toolbarBadgeItems,
  useToolbarNotices,
} from "./ToolbarNotices.container";
import { useToolbar } from "./useToolbar";

type HeaderFit = {
  hideSaveInHeader: boolean;
  collapsed: boolean;
};

const INITIAL_FIT: HeaderFit = { hideSaveInHeader: false, collapsed: false };
const BADGE_KEY_SEPARATOR = "\u0000";

/**
 * ペインの上に置く、プロジェクトの名前、初期の状態に戻す、保存の状態、実行のボタン。
 * 狭い配置では 1 段に収め、「実行環境を起動し直す」、保存の状態のヘルプ、「初期の状態に戻す」を「…」のメニューに入れる。
 * 広い配置では、「実行環境を起動し直す」を下のパネルのタブの並びに置く。
 * 埋め込みのときは、ページのヘッダの代わりのツールバーとして出す。
 * ライセンスのページへのリンクは、広い配置では保存の状態のヘルプの隣に、狭い配置では「…」のメニューに置く。新しいタブで開く。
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
  const {
    busy,
    startup,
    canRun,
    hasSaved,
    versionChanged,
    bootNotice,
    saveFailed,
    overLimit,
    savePending,
    commandFailed,
    restartReadFailed,
    bootFailed,
    reloadNotice,
    installWarning,
    running,
    run,
    runRef,
    confirming,
    openConfirm,
    cancelConfirm,
    resetting,
    resetFailed,
    reset,
  } = useToolbar(session, narrow);

  const installFailed = narrow && startup.kind === "install-failed";
  // constraint: 記事の枠は起動に失敗しても編集して保存するので、保存の状態を出し続ける。起動に失敗した後も startup は installing のままである
  const saveHidden = bootFailed && !embedded;
  const installing = startup.kind === "installing" && !bootFailed;
  useToolbarNotices({
    bootNotice,
    commandFailed,
    installFailed,
    installWarning,
    reloadNotice,
    resetFailed,
    restartReadFailed,
  });

  const baseBadges = toolbarBadgeItems({
    bootNotice,
    commandFailed,
    installFailed,
    restartReadFailed,
    versionChanged,
  });
  const saveLabel = saveStatusLabel({
    canSave: session.canSave,
    installing,
    overLimit,
    saveFailed,
  });
  const saveAlert = saveAlertBadgeItem({
    hidden: saveHidden,
    canSave: session.canSave,
    installing,
    overLimit,
    saveFailed,
  });

  const headerRef = useRef<HTMLElement>(null);
  const actionsRef = useRef<HTMLDivElement>(null);
  const saveRef = useRef<HTMLOutputElement>(null);
  const noticesRef = useRef<HTMLDivElement>(null);
  const measuredRef = useRef<{
    saveWidth: number;
    badgeWidths: Map<string, number>;
    badgeGap: number;
    signature: string;
  }>({
    saveWidth: 0,
    badgeWidths: new Map(),
    badgeGap: 0,
    signature: "",
  });
  const [fontsVersion, setFontsVersion] = useState(0);
  const [fit, setFit] = useState<HeaderFit>(INITIAL_FIT);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const settlingRef = useRef(false);
  const seenKeysRef = useRef<readonly string[]>([]);

  const baseBadgesKey = baseBadges.map(badgeItemKey).join(BADGE_KEY_SEPARATOR);
  const hasSaveAlert = saveAlert !== undefined;

  useEffect(() => subscribeFontChanges(() => setFontsVersion((version) => version + 1)), []);

  useLayoutEffect(() => {
    if (baseBadges.length === 0) return;

    const itemKeys = baseBadgesKey === "" ? [] : baseBadgesKey.split(BADGE_KEY_SEPARATOR);

    const evaluate = () => {
      const header = headerRef.current;
      const actions = actionsRef.current;
      const notices = noticesRef.current;
      if (!header || !actions || !notices || header.clientWidth <= 0) return;

      // constraint: 詳細を開いている間は、収まらなくなったときのまとめ直しだけを進め、展開へは戻さない。
      // constraint: まとめた直後の 1 回は進め、まとめたバッジの幅で保存の状態の文を隠すかを決める
      const detailOpen = isBadgeDetailOpen(notices);
      if (detailOpen && fit.collapsed && !settlingRef.current) return;
      // constraint: 詳細を開いた後に知らせも保存の失敗も増えていないときは、幅が変わってもまとめ直さない
      const presentKeys = hasSaveAlert ? [...itemKeys, "save-alert"] : itemKeys;
      if (!detailOpen) seenKeysRef.current = presentKeys;
      else if (!fit.collapsed && presentKeys.every((key) => seenKeysRef.current.includes(key)))
        return;

      const group = notices.querySelector<HTMLElement>("[data-state-badge-group]");
      const signature = `${badgeMetricsSignature(group ?? header)}|${fontsVersion}`;
      if (measuredRef.current.signature !== signature) {
        measuredRef.current.badgeWidths.clear();
        measuredRef.current.signature = signature;
        if (fit.hideSaveInHeader || fit.collapsed) {
          measuredRef.current.saveWidth = 0;
          setFit(INITIAL_FIT);
          return;
        }
      }

      if (!fit.hideSaveInHeader && saveRef.current !== null) {
        const sw = saveRef.current.getBoundingClientRect().width;
        if (sw > 0) measuredRef.current.saveWidth = Math.ceil(sw);
      }

      let badgesWidth: number;
      if (!fit.collapsed) {
        const measured = group === null ? undefined : measureExpandedBadges(group, itemKeys);
        if (measured === undefined) return;
        for (const [key, width] of measured.widths) measuredRef.current.badgeWidths.set(key, width);
        measuredRef.current.badgeGap = measured.gap;
        measuredRef.current.signature = signature;
        badgesWidth = measured.total;
      } else {
        const estimated = estimateBadgesWidth(
          itemKeys,
          measuredRef.current.badgeWidths,
          measuredRef.current.badgeGap,
        );
        if (estimated === undefined) {
          setFit((current) => ({ ...current, collapsed: false }));
          return;
        }
        badgesWidth = estimated;
      }

      if (badgesWidth <= 0) return;

      const headerStyle = getComputedStyle(header);
      const innerWidth =
        header.clientWidth -
        (Number.parseFloat(headerStyle.paddingLeft) || 0) -
        (Number.parseFloat(headerStyle.paddingRight) || 0);
      const headerGap = Number.parseFloat(headerStyle.columnGap) || 0;
      const actionsGap = Number.parseFloat(getComputedStyle(actions).columnGap) || 0;

      let leftWidth = 0;
      let leftCount = 0;
      for (const child of header.children) {
        if (child === actions || child === notices) continue;
        if (getComputedStyle(child).position === "absolute") continue;
        leftWidth += Math.ceil(child.getBoundingClientRect().width);
        leftCount += 1;
      }

      const saveParent = saveRef.current?.parentElement;
      const saveGap =
        !narrow && saveParent !== null && saveParent !== undefined
          ? Number.parseFloat(getComputedStyle(saveParent).columnGap) || 0
          : actionsGap;
      const saveWidthWithGap =
        !saveHidden && measuredRef.current.saveWidth > 0
          ? measuredRef.current.saveWidth + saveGap
          : 0;
      const actionsCurrentWidth = Math.ceil(actions.getBoundingClientRect().width);
      const actionsWithoutSave = fit.hideSaveInHeader
        ? actionsCurrentWidth
        : Math.max(0, actionsCurrentWidth - saveWidthWithGap);
      const actionsWithSave = actionsWithoutSave + saveWidthWithGap;
      const gapsTotal = headerGap * (leftCount + 1);
      const fitsWithSave = leftWidth + actionsWithSave + badgesWidth + gapsTotal <= innerWidth;

      let nextHideSave = false;
      let nextCollapsed = false;
      if (!narrow) {
        if (!fitsWithSave) {
          if (baseBadges.length >= MIN_SUMMARY_COUNT) {
            nextCollapsed = true;
            if (fit.collapsed && group !== null) {
              const summaryWidth = Math.ceil(group.getBoundingClientRect().width);
              const fitsSummaryWithSave =
                leftWidth + actionsWithSave + summaryWidth + gapsTotal <= innerWidth;
              nextHideSave = !saveHidden && !fitsSummaryWithSave;
            }
          } else {
            nextHideSave = !saveHidden;
            nextCollapsed = hasSaveAlert;
          }
        }
      } else if (!fitsWithSave) {
        nextHideSave = !saveHidden;
        const fitsWithoutSave =
          leftWidth + actionsWithoutSave + badgesWidth + gapsTotal <= innerWidth;
        nextCollapsed =
          hasSaveAlert || (baseBadges.length >= MIN_SUMMARY_COUNT && !fitsWithoutSave);
      }

      if (detailOpen && fit.collapsed) nextCollapsed = true;
      settlingRef.current = detailOpen && !fit.collapsed && nextCollapsed;

      setFit((current) =>
        current.hideSaveInHeader === nextHideSave && current.collapsed === nextCollapsed
          ? current
          : { hideSaveInHeader: nextHideSave, collapsed: nextCollapsed },
      );
    };

    evaluate();
    const resizeObserver = new ResizeObserver(evaluate);
    if (headerRef.current) resizeObserver.observe(headerRef.current);
    if (noticesRef.current) {
      resizeObserver.observe(noticesRef.current);
      const group = noticesRef.current.querySelector<HTMLElement>("[data-state-badge-group]");
      if (group) resizeObserver.observe(group);
    }
    const detailObserver = new MutationObserver(() => {
      if (!isBadgeDetailOpen(noticesRef.current)) evaluate();
    });
    if (noticesRef.current) {
      detailObserver.observe(noticesRef.current, {
        attributes: true,
        attributeFilter: ["aria-expanded"],
        // constraint: 1 件へ減った詳細を閉じるとバッジが作り直されるだけで、属性も帯の大きさも変わらないことがある
        childList: true,
        subtree: true,
      });
    }
    window.addEventListener("resize", evaluate);
    return () => {
      resizeObserver.disconnect();
      detailObserver.disconnect();
      window.removeEventListener("resize", evaluate);
    };
  }, [
    baseBadges.length,
    baseBadgesKey,
    saveHidden,
    fit.collapsed,
    fit.hideSaveInHeader,
    fontsVersion,
    hasSaveAlert,
    narrow,
    saveLabel,
  ]);

  // constraint: まとめた詳細を開いている間は、残りが保存の失敗だけになっても、詳細を消さないように収まりの判定を保つ
  const activeFit = baseBadges.length === 0 && !(summaryOpen && hasSaveAlert) ? INITIAL_FIT : fit;
  const includeSaveAlert =
    activeFit.hideSaveInHeader && activeFit.collapsed && saveAlert !== undefined;
  const shownBadges = includeSaveAlert ? [...baseBadges, saveAlert] : baseBadges;
  // constraint: バッジが全て消えると詳細の閉じる知らせが来ないので、開いている控えをここで戻す
  if (summaryOpen && shownBadges.length === 0) setSummaryOpen(false);
  const menuSaveStatus =
    narrow && activeFit.hideSaveInHeader && !saveHidden && saveAlert === undefined
      ? saveLabel
      : undefined;
  const helpSaveStatus =
    !narrow && activeFit.hideSaveInHeader && !saveHidden && saveAlert === undefined
      ? saveLabel
      : undefined;

  // constraint: 残りが保存の失敗だけの詳細は閉じるとバッジが消えるので、残る操作へフォーカスを移す
  const handleSummaryOpenChange = (isOpen: boolean, focusedTrigger?: boolean) => {
    setSummaryOpen(isOpen);
    if (isOpen || focusedTrigger !== true || baseBadges.length > 0) return;
    const testId = narrow ? "playground-code-menu" : "playground-code-help";
    actionsRef.current?.querySelector<HTMLElement>(`[data-testid="${testId}"]`)?.focus();
  };

  const band = BAND_CLASS[narrow ? "narrow" : "wide"];
  const licensesUrl = `/licenses/?material=${encodeURIComponent(session.materialId)}`;
  return (
    <div className={band.root}>
      <header
        className={band.header}
        data-element={embedded ? "ツールバー" : undefined}
        data-testid={embedded ? "playground-code-toolbar" : undefined}
        ref={headerRef}
      >
        {!embedded && !narrow && <ListBackLink />}
        {title}
        {!embedded && session.sample ? (
          <SampleMenu
            currentId={session.sample.id}
            needsConfirm={needsSwitchConfirm({
              overLimit,
              saveFailed,
              savePending,
            })}
            options={SAMPLE_OPTIONS}
            projectName={session.projectName}
          />
        ) : (
          <span className={band.name}>{session.projectName}</span>
        )}
        {!narrow && hasSaved && (
          <Button
            data-element="「初期の状態に戻す」ボタン"
            data-kind="操作"
            data-testid="playground-code-reset"
            disabled={busy || running}
            onClick={openConfirm}
            size="XS"
            variant="secondary"
          >
            初期の状態に戻す
          </Button>
        )}
        <div className={band.actions} ref={actionsRef}>
          {!saveHidden && (
            <span
              className={
                narrow && activeFit.hideSaveInHeader
                  ? bandStyles["srOnly"]
                  : bandStyles["saveGroup"]
              }
            >
              <output
                className={
                  !narrow && activeFit.hideSaveInHeader
                    ? bandStyles["srOnly"]
                    : bandStyles["saveStatus"]
                }
                data-element="保存の状態"
                data-testid="playground-code-save-status"
                ref={saveRef}
              >
                {saveLabel}
              </output>
              {!narrow && (
                <HelpButton
                  density="compact"
                  label="保存の状態について"
                  marks={{
                    button: { "data-element": "保存の状態のヘルプ", "data-kind": "操作" },
                    panel: { "data-element": "保存の状態のヘルプの説明" },
                  }}
                  testIds={{ button: "playground-code-help", panel: "playground-code-help-text" }}
                >
                  <SaveHelpLines
                    lines={
                      helpSaveStatus === undefined
                        ? SAVE_HELP_LINES
                        : [`保存の状態: ${helpSaveStatus}`, ...SAVE_HELP_LINES]
                    }
                  />
                </HelpButton>
              )}
            </span>
          )}
          {!narrow && (
            <span className={styles["licenses"]}>
              <span className={styles["licensesLink"]}>
                <Link
                  data-element="「ライセンス」リンク"
                  data-kind="操作"
                  data-testid="playground-code-licenses"
                  href={licensesUrl}
                  isExternal
                  isStandalone
                >
                  ライセンス
                </Link>
              </span>
            </span>
          )}
          <Button
            data-element="「実行」ボタン"
            data-kind="操作"
            data-testid="playground-code-run"
            disabled={busy || !canRun}
            isLoading={running}
            onClick={run}
            ref={runRef}
            size="XS"
          >
            実行
          </Button>
          {narrow && (
            <MenuWithHelp
              hasHelp={!saveHidden}
              helpLines={SAVE_HELP_LINES}
              items={[
                ...(embedded ? [] : [listMenuItem]),
                {
                  id: "restart",
                  label: "実行環境を起動し直す",
                  onSelect: () => void session.restart(),
                  isDisabled: busy,
                  mark: {
                    "data-element": "メニューの「実行環境を起動し直す」",
                    "data-kind": "操作",
                  },
                  testId: "playground-code-menu-restart",
                },
                ...(hasSaved
                  ? [
                      {
                        id: "reset",
                        label: "初期の状態に戻す",
                        onSelect: openConfirm,
                        isDanger: true,
                        isDisabled: busy || running,
                        mark: {
                          "data-element": "メニューの「初期の状態に戻す」",
                          "data-kind": "操作" as const,
                        },
                        testId: "playground-code-menu-reset",
                      },
                    ]
                  : []),
              ]}
              saveStatusText={menuSaveStatus}
              trailingItems={[
                {
                  id: "licenses",
                  label: "ライセンス",
                  onSelect: () => {
                    window.open(licensesUrl, "_blank", "noopener,noreferrer");
                  },
                  mark: { "data-element": "メニューの「ライセンス」", "data-kind": "操作" },
                  testId: "playground-code-menu-licenses",
                },
              ]}
            />
          )}
        </div>
        <ToolbarNotices
          collapsed={activeFit.collapsed}
          items={shownBadges}
          onSummaryOpenChange={handleSummaryOpenChange}
          rootRef={noticesRef}
        />
      </header>
      <ConfirmDialog
        confirmLabel="初期の状態に戻す"
        isConfirming={resetting}
        isOpen={confirming}
        onCancel={cancelConfirm}
        onConfirm={reset}
        marks={RESET_DIALOG_MARKS}
        testIds={RESET_DIALOG_TEST_IDS}
        title="初期の状態に戻しますか"
      >
        <span className={bandStyles["dialogBody"]}>
          <span>{resetConfirmMessage(session.project.database === true)}</span>
          <span className={bandStyles["danger"]}>この操作は取り消せません。</span>
        </span>
      </ConfirmDialog>
    </div>
  );
}
