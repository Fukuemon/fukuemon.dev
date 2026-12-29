import { clsx } from "clsx";
import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";

import styles from "./FileTree.module.css";
import { problemOf } from "./file-tree-model";

// constraint: IME の変換中の keydown の keyCode は 229 になる(出典: https://w3c.github.io/uievents/#determine-keydown-keyup-keyCode)
const IME_PROCESSING_KEY_CODE = 229;

/** 呼ぶ側の Promise が失敗したときに、欄の下に出す理由。 */
const REJECTED_MESSAGE = "名前を確認できませんでした。もう一度試してください。";

type NameFieldProps = {
  label: string;
  initialValue: string;
  /** 開いたときに選ぶ範囲の終わり。始まりは 0 である。 */
  selectionEnd: number;
  siblings: readonly string[];
  /** 確定した名前を渡す。呼ぶ側が名前を断ったときは、理由の文を返す。 */
  onCommit: (name: string) => string | undefined | Promise<string | undefined>;
  onCancel: () => void;
};

/**
 * 木の行の中の名前の欄。開くとフォーカスを移し、selectionEnd までを選ぶ。
 * Enter のキーで確定し、名前に誤りがあるか、呼ぶ側が名前を断ったときは、欄を開いたまま、欄の下に理由を出す。Esc のキーでやめる。
 * 欄からフォーカスが外れたときは、誤りの無い名前なら確定し、空か誤りがあるか、呼ぶ側が断ったときはやめる。ほかのウィンドウへ移って外れたときは、確定もやめるもしない。
 * 名前を変えずに確定したときは、やめたときと同じにする。
 * 触る端末では、行の上下の余白に欄を広げ、行の高さを 44px のまま欄を 44px で押せるようにする（apps/playground/adr/dense-text-and-targets.md）。
 */
export function NameField({
  label,
  initialValue,
  selectionEnd,
  siblings,
  onCommit,
  onCancel,
}: NameFieldProps) {
  const [value, setValue] = useState(initialValue);
  const [error, setError] = useState<string | undefined>(undefined);
  const inputRef = useRef<HTMLInputElement>(null);
  // constraint: Enter か Esc で終えた後に、欄が外れて blur が届いても、2 度目の確定ややめるを呼ばない
  const isDone = useRef(false);
  const isBusyRef = useRef(false);
  const blurredWhileBusy = useRef(false);
  const [isBusy, setBusy] = useState(false);
  const errorId = useId();

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.setSelectionRange(0, selectionEnd);
  }, [selectionEnd]);

  const cancel = () => {
    // constraint: 呼ぶ側が決める前にやめると、決まった後の操作だけが実行される。決まるまでは、やめるを受けない
    if (isDone.current || isBusyRef.current) return;
    isDone.current = true;
    onCancel();
  };

  const finish = (problem: string | undefined, isBlur: boolean) => {
    if (problem === undefined) {
      isDone.current = true;
      return;
    }
    if (isBlur) return cancel();
    setError(problem);
  };

  const submit = (isBlur: boolean) => {
    if (isDone.current || isBusyRef.current) return;
    const name = value.trim();
    if (name !== "" && name === initialValue) return cancel();
    const invalid = problemOf(name, siblings);
    if (invalid !== undefined) return finish(invalid, isBlur);
    const outcome = onCommit(name);
    if (!(outcome instanceof Promise)) return finish(outcome, isBlur);
    // constraint: 呼ぶ側が決めるまで、確定を重ねて受けない。待つ間にフォーカスが外れたときは、断られたらやめる
    isBusyRef.current = true;
    blurredWhileBusy.current = false;
    setBusy(true);
    void outcome
      .catch(() => REJECTED_MESSAGE)
      .then((problem) => {
        isBusyRef.current = false;
        setBusy(false);
        finish(problem, isBlur || blurredWhileBusy.current);
      });
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    // constraint: IME の変換を確定する Enter では、名前を確定しない。Safari は変換を確定する Enter を、isComposing を外し keyCode を 229 にして送る
    if (event.nativeEvent.isComposing || event.keyCode === IME_PROCESSING_KEY_CODE) return;
    if (event.key === "Enter") {
      event.preventDefault();
      submit(false);
    } else if (event.key === "Escape") {
      event.preventDefault();
      cancel();
    }
  };

  return (
    // constraint: 欄の枠と余白の分だけ左へ寄せ、欄の中の名前を、ふだんの行の名前と同じ位置に描く
    <span className={styles["field"]}>
      <input
        aria-busy={isBusy || undefined}
        aria-describedby={error === undefined ? undefined : errorId}
        aria-invalid={error === undefined ? undefined : true}
        aria-label={label}
        autoCapitalize="off"
        autoComplete="off"
        autoCorrect="off"
        // constraint: 欄の行には輪を引かないので、欄が自分の輪を持つ。輪は枠に重ねて内側に引き、枠と二重にしない
        className={clsx(styles["input"], error !== undefined && styles["inputInvalid"])}
        data-focus-ring="inset"
        onBlur={() => {
          // constraint: ほかのウィンドウへ移ったときは、戻ると欄にフォーカスが戻るので、確定もやめるもしない
          if (!document.hasFocus()) return;
          if (isBusyRef.current) blurredWhileBusy.current = true;
          else submit(true);
        }}
        onChange={(event) => {
          setValue(event.target.value);
          if (error !== undefined) setError(problemOf(event.target.value.trim(), siblings));
        }}
        onKeyDown={handleKeyDown}
        ref={inputRef}
        spellCheck={false}
        value={value}
      />
      {error !== undefined && (
        <span className={styles["fieldError"]} id={errorId}>
          <svg
            aria-hidden="true"
            className={styles["fieldErrorIcon"]}
            height="16"
            viewBox="0 0 16 16"
            width="16"
          >
            <circle cx="8" cy="8" fill="none" r="7" stroke="currentColor" strokeWidth="1.5" />
            <path d="M8 4v5M8 11v1" stroke="currentColor" strokeWidth="1.5" />
          </svg>
          {error}
        </span>
      )}
    </span>
  );
}
