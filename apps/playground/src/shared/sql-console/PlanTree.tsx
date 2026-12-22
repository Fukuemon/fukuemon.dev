import { TreeView } from "@fukuemon/ui";

import type { JsonPlan } from "./plan";
import { formatMs } from "./result";
import styles from "./PlanTree.module.css";

/** JSON の実行計画を、全ての節を開いたツリーで出し、計画と実行にかかった時間を添える。 */
export function PlanTree({ plan }: { plan: JsonPlan }) {
  const ids: string[] = [];
  const collect = (node: JsonPlan["root"]) => {
    ids.push(node.id);
    node.children?.forEach(collect);
  };
  collect(plan.root);
  return (
    <div className={styles["root"]}>
      <TreeView
        defaultExpandedIds={ids}
        items={[plan.root]}
        label="実行計画"
        density="compact"
        textSize="body-compact"
      />
      {plan.planningMs !== undefined && (
        <p className={styles["time"]}>Planning Time: {formatMs(plan.planningMs)}</p>
      )}
      {plan.executionMs !== undefined && (
        <p className={styles["time"]}>Execution Time: {formatMs(plan.executionMs)}</p>
      )}
    </div>
  );
}
