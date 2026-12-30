import { KeyBar } from "../../../shared/key-bar/KeyBar";
import { useProjectSave } from "../state/useProjectSave";
import styles from "./NodeKeyBar.module.css";

/** Node の実行環境の画面のキーの列。「保存」は、エディタのタブの帯の「保存」と同じ値で出す。 */
export function NodeKeyBar({ enabled, embedded }: { enabled: boolean; embedded: boolean }) {
  const save = useProjectSave();
  return (
    // constraint: 「保存」の狭い配置の丸い形は、data-narrow-layout の中だけに当たる
    <div className={styles["root"]} data-narrow-layout>
      <KeyBar
        embedded={embedded}
        enabled={enabled}
        save={
          save && !save.hidden
            ? {
                done: save.done,
                failed: save.failed,
                onSave: save.save,
                pending: save.pending,
                status: save.statusLabel,
              }
            : undefined
        }
      />
    </div>
  );
}
