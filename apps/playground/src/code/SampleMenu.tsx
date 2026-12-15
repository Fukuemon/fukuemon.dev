import { ActionMenu, ConfirmDialog } from "@fukuemon/ui";
import { useEffect, useState } from "react";

import { SAMPLES, type Sample, sampleUrl } from "../data/samples/samples";
import { SAMPLE_SWITCH_DIALOG_TEST_IDS } from "./messages";

/**
 * ヘッダのプロジェクトの名前を兼ねる、サンプルを切り替えるメニュー。選んだサンプルのページを読み込み直して開く。
 * 今のサンプルを選んだときは何もしない。needsConfirm のときは、保存していない変更が消えることを確かめてから切り替える。
 */
export function SampleMenu({
  sample,
  projectName,
  needsConfirm,
}: {
  sample: Sample;
  projectName: string;
  needsConfirm: boolean;
}) {
  const [target, setTarget] = useState<Sample>();
  const [switching, setSwitching] = useState(false);

  // bfcache から戻ったとき、切り替え中の読み込み表示とダイアログが残って閉じられなくなるのを防ぐ
  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      setSwitching(false);
      setTarget(undefined);
    };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, []);

  const go = (next: Sample) => {
    setSwitching(true);
    window.location.assign(sampleUrl(next));
  };

  return (
    <>
      <ActionMenu
        align="start"
        buttonText={projectName}
        density="compact"
        items={SAMPLES.map((item) => ({
          id: item.id,
          label: item.name,
          isChecked: item.id === sample.id,
          onSelect: () => {
            if (item.id === sample.id) return;
            if (needsConfirm) setTarget(item);
            else go(item);
          },
          testId: `playground-code-sample-item-${item.id}`,
        }))}
        label="サンプルを切り替える"
        testId="playground-code-sample-menu"
      />
      <ConfirmDialog
        confirmLabel="切り替える"
        isConfirming={switching}
        isOpen={target !== undefined}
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
