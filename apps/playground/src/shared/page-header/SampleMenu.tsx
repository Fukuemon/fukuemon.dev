import { ActionMenu, ConfirmDialog } from "@fukuemon/ui";
import { useEffect, useRef, useState } from "react";

import { SAMPLE_SWITCH_DIALOG_MARKS, SAMPLE_SWITCH_DIALOG_TEST_IDS } from "./test-ids";

/** メニューに並べるサンプル。url は、そのサンプルを開くページの URL である。 */
export type SampleOption = { id: string; name: string; url: string };

/**
 * ヘッダのプロジェクトの名前を兼ねる、サンプルを切り替えるメニュー。options を渡された順に並べ、選んだサンプルの url を読み込み直して開く。
 * 今のサンプル（currentId）を選んだときは何もしない。needsConfirm のときは、保存していない変更が消えることを確かめてから切り替える。
 */
export function SampleMenu({
  options,
  currentId,
  projectName,
  needsConfirm,
  beforeSwitch,
}: {
  options: readonly SampleOption[];
  currentId: string;
  projectName: string;
  needsConfirm: boolean;
  /** 切り替える直前に呼ぶ。Promise を返すときは待ち、false で解決したら切り替えない。 */
  beforeSwitch?: (() => Promise<boolean> | undefined) | undefined;
}) {
  const [target, setTarget] = useState<SampleOption>();
  const [switching, setSwitching] = useState(false);
  /** 切り替える直前の処理を終えて、ページを移ったか。 */
  const left = useRef(false);

  // constraint: bfcache から戻ったとき、切り替え中の読み込み表示とダイアログが残って閉じられなくなるのを防ぐ
  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      // constraint: 直前の処理で保存した内容を消した画面は、残すと保存と食い違うので、読み込み直す
      if (left.current) {
        window.location.reload();
        return;
      }
      setSwitching(false);
      setTarget(undefined);
    };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, []);

  const go = (next: SampleOption) => {
    setSwitching(true);
    const ready = beforeSwitch?.();
    if (ready === undefined) {
      window.location.assign(next.url);
      return;
    }
    void ready.then((proceed) => {
      if (proceed) {
        left.current = true;
        window.location.assign(next.url);
        return;
      }
      setSwitching(false);
      setTarget(undefined);
    });
  };

  return (
    <>
      <ActionMenu
        align="start"
        buttonText={projectName}
        density="compact"
        items={options.map((item) => ({
          id: item.id,
          label: item.name,
          isChecked: item.id === currentId,
          onSelect: () => {
            if (item.id === currentId) return;
            if (needsConfirm) setTarget(item);
            else go(item);
          },
          mark: {
            "data-element": "サンプルのメニューの項目",
            "data-kind": "操作",
            "data-repeat": "playground-code-sample-item-{id}",
          },
          testId: `playground-code-sample-item-${item.id}`,
        }))}
        label="サンプルを切り替える"
        mark={{ "data-element": "プロジェクトの名前", "data-kind": "操作" }}
        testId="playground-code-sample-menu"
        triggerFont="inherit"
        triggerSize="large"
      />
      <ConfirmDialog
        confirmLabel="切り替える"
        isConfirming={switching}
        isOpen={target !== undefined}
        marks={SAMPLE_SWITCH_DIALOG_MARKS}
        onCancel={() => setTarget(undefined)}
        onConfirm={() => target && go(target)}
        testIds={SAMPLE_SWITCH_DIALOG_TEST_IDS}
        title="サンプルを切り替えますか"
      >
        保存していない変更は消えます。
      </ConfirmDialog>
    </>
  );
}
