import styles from "./StartupSteps.module.css";
import type { Step, StepState } from "./startup-steps.logic";

const MARKS: Record<StepState, string | undefined> = {
  done: "✓",
  failed: "✕",
  current: undefined,
  todo: undefined,
};

/** 印は読み上げないので、終わりと失敗は文でも伝える。 */
const STATE_TEXTS: Record<StepState, string | undefined> = {
  done: "（完了）",
  failed: "（失敗）",
  current: undefined,
  todo: undefined,
};

/** 起動の 3 つの段階を縦に並べる。進行中の段階には aria-current を付ける。 */
export function StartupSteps({ steps }: { steps: readonly Step[] }) {
  return (
    <ol className={styles["steps"]} data-testid="playground-code-startup-steps">
      {steps.map((step, index) => (
        <li
          aria-current={step.state === "current" ? "step" : undefined}
          className={styles[step.state]}
          data-state={step.state}
          key={step.label}
        >
          <span aria-hidden="true" className={styles["mark"]}>
            {MARKS[step.state] ?? index + 1}
          </span>
          <span>
            {step.label}
            {STATE_TEXTS[step.state] && (
              <span className={styles["srOnly"]}>{STATE_TEXTS[step.state]}</span>
            )}
            {step.hint && <small className={styles["hint"]}>{step.hint}</small>}
          </span>
        </li>
      ))}
    </ol>
  );
}
