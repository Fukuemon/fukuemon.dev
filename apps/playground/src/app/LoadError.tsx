import { Button, Link } from "@fukuemon/ui";

import type { LoadFailed } from "../infrastructure/project/project";
import { PLAYGROUND_LIST_URL } from "../shared/page-header/ListBackLink";
import { useThemedUrl } from "../shared/theme/useThemeChoice";
import styles from "./LoadError.module.css";
import { title } from "./Titles";

/**
 * プロジェクトを開けなかったときの案内。見つからないか、`runtimes` で選んだ実行環境で動かせないときは、一覧から開き直す案内を出す。
 * 読み込めなかったときは、ページを読み直すボタンを出す。読み込みの結果を覚えた Promise を捨てずに、最初からやり直すためである。
 */
export function LoadError({
  embedded,
  reason,
}: {
  embedded: boolean;
  reason: LoadFailed["reason"];
}) {
  function Heading() {
    return title;
  }
  return (
    <div className={styles["root"]}>
      {/* oxlint-disable-next-line react/static-components */}
      {!embedded && <Heading />}
      {reason === "unavailable" ? (
        <div
          className={styles["failed"]}
          data-element="プロジェクトを読み込めなかったことの文"
          data-testid="playground-code-load-failed"
        >
          <p className={styles["text"]}>プロジェクトを読み込めませんでした。</p>
          <Button
            data-element="「読み直す」ボタン"
            data-kind="操作"
            data-testid="playground-code-load-retry"
            onClick={() => window.location.reload()}
            size="XS"
          >
            読み直す
          </Button>
          <ListLink />
        </div>
      ) : (
        <div
          className={styles["notFound"]}
          data-element="プロジェクトが見つからないことの文"
          data-testid="playground-code-not-found"
        >
          <p className={styles["text"]}>
            プロジェクトが見つかりません。プレイグラウンドの一覧から開き直してください。
          </p>
          <ListLink />
        </div>
      )}
    </div>
  );
}

function ListLink() {
  const href = useThemedUrl(PLAYGROUND_LIST_URL);
  return (
    <Link
      data-element="「プレイグラウンドの一覧へ」リンク"
      data-kind="操作"
      data-testid="playground-code-error-list"
      href={href}
    >
      プレイグラウンドの一覧へ
    </Link>
  );
}
