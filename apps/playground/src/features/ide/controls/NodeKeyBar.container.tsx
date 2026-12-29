import { KeyBar } from "../../../shared/key-bar/KeyBar";
import { useProjectSave } from "../state/useProjectSave";

/** Node の実行環境の画面のキーの列。「保存」は、エディタのタブの帯の「保存」と同じ値で出す。 */
export function NodeKeyBar({ enabled }: { enabled: boolean }) {
  const save = useProjectSave();
  return (
    <KeyBar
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
  );
}
