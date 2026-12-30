import { clsx } from "clsx";

import { StatusBadge, type StatusBadgeProps } from "../../base/StatusBadge/StatusBadge";
import { ToolPane, type ToolPaneState } from "../ToolPane/ToolPane";
import styles from "./HttpExchangeList.module.css";

const HTTP_SUCCESS_MIN = 200;
const HTTP_REDIRECT_MIN = 300;
const HTTP_CLIENT_ERROR_MIN = 400;
const HTTP_SERVER_ERROR_MIN = 500;

/** 通信する者。1 つの流れの中で、並べた順に区別の色を 1 つずつ当てる。 */
export type HttpActor = { id: string; name: string };

/** HTTP のヘッダの 1 行。 */
export type HttpHeader = { name: string; value: string };

/** リクエストかレスポンスの片側。 */
export type HttpMessage = { headers: readonly HttpHeader[]; body?: string };

/** 1 つの行き来。status が無いものは、レスポンスが届かなかったリクエストである。 */
export type HttpExchange = {
  id: string;
  fromId: string;
  toId: string;
  method: string;
  url: string;
  status?: number;
  request?: HttpMessage;
  response?: HttpMessage;
};

/** HTTP の行き来の一覧の props。選んでいる行き来は呼ぶ側が持つ。 */
export type HttpExchangeListProps = {
  title?: string | undefined;
  actors: readonly HttpActor[];
  exchanges: readonly HttpExchange[];
  selectedId?: string | undefined;
  onSelect: (id: string) => void;
  /** 渡すと、一覧の代わりに、待っている間の空の中身、読み込み中、エラーのどれかを出す。 */
  state?: Extract<ToolPaneState, { kind: "pending" | "loading" | "error" }> | undefined;
};

const ACTOR_CLASS_NAMES = [
  styles["actor0"],
  styles["actor1"],
  styles["actor2"],
  styles["actor3"],
  styles["actor4"],
  styles["actor5"],
] as const;

/** 者の名前を、区別の色で書く。色は actors の中の順で決まり、7 つ目からは最初の色に戻る。 */
function ActorName({ actors, id }: { actors: readonly HttpActor[]; id: string }) {
  const index = Math.max(
    0,
    actors.findIndex((actor) => actor.id === id),
  );
  return (
    <span className={clsx(styles["actor"], ACTOR_CLASS_NAMES[index % ACTOR_CLASS_NAMES.length])}>
      {actors.find((actor) => actor.id === id)?.name ?? id}
    </span>
  );
}

/** 状態コードの印の種類と文字。packages/ui/DesignDoc.md の「HTTP の流れの色」の対応に従う。 */
const statusOf = (
  status: number | undefined,
): Required<Pick<StatusBadgeProps, "tone" | "label">> => {
  if (status === undefined) return { tone: "danger", label: "届かなかった" };
  const label = String(status);
  if (status >= HTTP_SERVER_ERROR_MIN) return { tone: "danger", label };
  if (status >= HTTP_CLIENT_ERROR_MIN) return { tone: "warning", label };
  if (status >= HTTP_REDIRECT_MIN) return { tone: "info", label };
  if (status >= HTTP_SUCCESS_MIN) return { tone: "success", label };
  return { tone: "neutral", label };
};

/** 1 つの行き来の、者の間の向き、メソッド、URL、状態コードの 2 行。一覧の行と詳細の頭に使う。 */
export function HttpExchangeSummary({
  actors,
  exchange,
}: {
  actors: readonly HttpActor[];
  exchange: HttpExchange;
}) {
  const status = statusOf(exchange.status);
  return (
    <>
      <span className={styles["route"]}>
        <ActorName actors={actors} id={exchange.fromId} />
        <span aria-hidden="true" className={styles["arrow"]}>
          →
        </span>
        <span className={styles["srOnly"]}>から</span>
        <ActorName actors={actors} id={exchange.toId} />
      </span>
      <span className={styles["request"]}>
        <span className={styles["method"]}>{exchange.method}</span>
        <span className={styles["url"]}>{exchange.url}</span>
        <StatusBadge density="compact" label={status.label} tone={status.tone} />
      </span>
    </>
  );
}

/**
 * 行き来したリクエストとレスポンスを、起きた順に並べた一覧。行ごとに、者、メソッド、URL、状態コードを出す。
 * 者の名前と状態コードは、色と一緒に文字でも出す。行を押すと onSelect を呼ぶ。
 *
 * @param props - 当事者、行き来と、選択の操作
 * @returns 一覧の領域の `<section>` 要素。state を省いて exchanges が空のときは「まだ通信がありません。」を出す
 * @example
 * ```tsx
 * <HttpExchangeList actors={actors} exchanges={exchanges} selectedId={id} onSelect={setId} />
 * ```
 */
export function HttpExchangeList({
  title = "HTTP の流れ",
  actors,
  exchanges,
  selectedId,
  onSelect,
  state,
}: HttpExchangeListProps) {
  const paneState: ToolPaneState =
    state ??
    (exchanges.length === 0
      ? { kind: "empty", message: "まだ通信がありません。" }
      : { kind: "ready" });
  return (
    <ToolPane state={paneState} title={title}>
      <ol className={styles["list"]}>
        {exchanges.map((exchange) => {
          const isSelected = exchange.id === selectedId;
          return (
            <li className={styles["item"]} key={exchange.id}>
              <button
                aria-current={isSelected ? "true" : undefined}
                className={clsx(styles["row"], isSelected && styles["rowSelected"])}
                data-focus-ring="inset"
                onClick={() => onSelect(exchange.id)}
                type="button"
              >
                <HttpExchangeSummary actors={actors} exchange={exchange} />
              </button>
            </li>
          );
        })}
      </ol>
    </ToolPane>
  );
}
