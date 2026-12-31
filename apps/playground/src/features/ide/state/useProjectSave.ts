import { createContext, createElement, type ReactNode, use } from "react";

import { saveStatusLabel } from "../../../domain/project/labels";
import { answerPrepareSwitch } from "../../../infrastructure/article-link/article-connection";
import { useArticleCommand } from "../../../infrastructure/article-link/useArticleCommand";
import { useNarrowWidth } from "../../../shared/layout/useLayoutMode";
import { useManualSave } from "../../../shared/notices/useManualSave";
import { useResettingNotice } from "../../../shared/notices/useResettingNotice";
import { useStore } from "../../../shared/store/useStore";
import {
  SAVE_CANNOT_DETAIL,
  SAVE_FAILED_DETAIL,
  SAVE_OVER_LIMIT_DETAIL,
} from "../session/messages.logic";
import { prepareNodeSwitch } from "../session/prepare-switch.adapter";
import type { NodeSession } from "../session/session.adapter";

/** 保存の通知の題と本文。保存できているか、上の帯の保存状態に任せるときは undefined を返す。 */
export function saveAlertNotice({
  hidden,
  canSave,
  installing,
  overLimit,
  saveFailed,
}: {
  /** 保存の状態を画面に出さないときは true にする。 */
  hidden: boolean;
  canSave: boolean;
  installing: boolean;
  overLimit: boolean;
  saveFailed: boolean;
}): { title: string; message: string } | undefined {
  if (hidden) return undefined;
  if (!canSave) return { title: "保存できません", message: SAVE_CANNOT_DETAIL };
  if (installing) return undefined;
  if (overLimit) return { title: "保存していません", message: SAVE_OVER_LIMIT_DETAIL };
  if (saveFailed) return { title: "保存できませんでした", message: SAVE_FAILED_DETAIL };
  return undefined;
}

/** 「保存」のボタン、保存の状態、手動の保存が読む値。 */
export type ProjectSave = {
  /** 手動の保存を呼ぶ。 */
  save: () => void;
  /** 完了の印を出す間は true である。 */
  done: boolean;
  /** 「保存」と保存の状態を出さないときは true である。 */
  hidden: boolean;
  pending: boolean;
  failed: boolean;
  /** `npm install` の途中は true である。起動に失敗した後は false である。 */
  installing: boolean;
  /** 保存の通知の題と本文。ある間は、保存の状態を画面に並べない。 */
  alert: { title: string; message: string } | undefined;
  statusLabel: string;
};

const ProjectSaveContext = createContext<ProjectSave | undefined>(undefined);

/** 保存の値を返す。ProjectSaveProvider の外では undefined を返す。 */
export const useProjectSave = (): ProjectSave | undefined => use(ProjectSaveContext);

/**
 * 手動の保存を 1 つだけ持ち、Context で配る。
 * 配置が替わっても完了の印と二重の保存の扱いを保つように、配置が替わっても作り直されない場所に置く。
 */
export function ProjectSaveProvider({
  session,
  embedded,
  stacked = false,
  children,
}: {
  session: NodeSession;
  embedded: boolean;
  /** 上下の配置では true にする。保存の状態の文を、幅にかかわらず広い配置の文にする。 */
  stacked?: boolean;
  children: ReactNode;
}) {
  const startup = useStore(session.startup);
  const bootFailed = useStore(session.bootFailed);
  const saveFailed = useStore(session.saveFailed);
  const overLimit = useStore(session.overLimit);
  const pending = useStore(session.savePending);
  const savedAt = useStore(session.savedAt);
  const compact = useNarrowWidth() && !stacked;

  // constraint: 記事の枠は起動に失敗しても編集して保存するので、保存の状態を出し続ける。起動に失敗した後も startup は installing のままである
  const hidden = bootFailed && !embedded;
  const installing = startup.kind === "installing" && !bootFailed;
  const alert = saveAlertNotice({
    hidden,
    canSave: session.canSave,
    installing,
    overLimit,
    saveFailed,
  });
  const notifyResetting = useResettingNotice(session.pendingReset.state);
  const { save, done } = useManualSave(async () => {
    notifyResetting();
    const isInstalling = () =>
      session.startup.getSnapshot().kind === "installing" && !session.bootFailed.getSnapshot();
    const noticeTitle = () =>
      saveAlertNotice({
        hidden: session.bootFailed.getSnapshot() && !embedded,
        canSave: session.canSave,
        installing: isInstalling(),
        overLimit: session.overLimit.getSnapshot(),
        saveFailed: session.saveFailed.getSnapshot(),
      })?.title;
    const pressedTitle = noticeTitle();
    let kept = pressedTitle !== undefined;
    // constraint: 描画はまとまることがあるので、通知が途切れたかは Store の変化ごとに見る
    const unsubscribes = [
      session.startup,
      session.bootFailed,
      session.saveFailed,
      session.overLimit,
    ].map((store) =>
      store.subscribe(() => {
        if (noticeTitle() !== pressedTitle) kept = false;
      }),
    );
    const wasPending = session.pendingReset.state.getSnapshot() !== "none";
    const outcome = await session.save().finally(() => {
      for (const unsubscribe of unsubscribes) unsubscribe();
    });
    // constraint: 確定できずにやめた保存は、知らせない
    if (wasPending && outcome.result === "failed") return { ...outcome, failure: undefined };
    const { result } = outcome;
    const resultNotice = saveAlertNotice({
      hidden: false,
      canSave: result !== "unavailable",
      installing: false,
      overLimit: result === "over-limit",
      saveFailed: result === "failed",
    });
    // constraint: 保存の通知は出た時に 1 回だけ読み上げるので、押した時から出たままの失敗と、通知を出さない起動の間と起動の失敗の後の失敗は、ここで知らせる。途中で一度消えた通知は、登録し直したときに読み上げる
    const silent =
      isInstalling() ||
      (session.bootFailed.getSnapshot() && !embedded) ||
      result === "unavailable" ||
      (kept && resultNotice?.title === pressedTitle);
    const spoken = silent ? resultNotice : undefined;
    // constraint: 通知の id を渡すので、次の保存が通ると、通知と一緒にこの Toast も消える
    return { ...outcome, failure: spoken && { id: "save", ...spoken } };
  }, [session.saveFailed, session.overLimit]);
  useArticleCommand("save", () => {
    if (!hidden) save();
  });
  useArticleCommand("prepare-switch", (command) => {
    if (command.type !== "prepare-switch") return;
    void answerPrepareSwitch(command.requestId, () => prepareNodeSwitch(session));
  });
  const statusLabel = saveStatusLabel({
    canSave: session.canSave,
    installing,
    overLimit,
    saveFailed,
    pending,
    savedAt,
    compact,
  });
  return createElement(
    ProjectSaveContext,
    {
      value: { save, done, hidden, pending, failed: saveFailed, installing, alert, statusLabel },
    },
    children,
  );
}
