import { Button, Link } from "@fukuemon/ui";

import type { LoadFailed } from "../data/project/project";
import { PLAYGROUND_LIST_URL } from "../shared/page-header/ListBackLink";
import { title } from "./titles";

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
  return (
    <div className="mx-auto flex w-full max-w-page min-w-0 flex-col gap-4">
      {!embedded && title}
      {reason === "unavailable" ? (
        <div
          className="flex flex-col items-start gap-3 p-3"
          data-testid="playground-code-load-failed"
        >
          <p className="text-body text-text">プロジェクトを読み込めませんでした。</p>
          <Button
            data-testid="playground-code-load-retry"
            onClick={() => window.location.reload()}
            size="XS"
          >
            読み直す
          </Button>
          <ListLink />
        </div>
      ) : (
        <div className="flex flex-col gap-2 p-3" data-testid="playground-code-not-found">
          <p className="text-body text-text">
            プロジェクトが見つかりません。プレイグラウンドの一覧から開き直してください。
          </p>
          <ListLink />
        </div>
      )}
    </div>
  );
}

function ListLink() {
  return (
    <Link data-testid="playground-code-error-list" href={PLAYGROUND_LIST_URL}>
      プレイグラウンドの一覧へ
    </Link>
  );
}
