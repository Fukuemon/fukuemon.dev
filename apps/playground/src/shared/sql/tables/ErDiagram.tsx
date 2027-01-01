import type { DatabaseSchema, SchemaResponse } from "@fukuemon/sql-runtime";
import { Loading } from "@fukuemon/ui";
import { use, useEffect, useState } from "react";

import { lowArticleWindowStore } from "../../layout/article-window";
import { EmbeddedFrameContext } from "../../layout/embedded-frame";
import { useLayoutMode, useNarrowWidth } from "../../layout/useLayoutMode";
import { useStore } from "../../store/useStore";
import { useSchema } from "./tables";
import styles from "./ErDiagram.module.css";

type Drawing =
  | { kind: "drawing" }
  | { kind: "drawn"; schema: DatabaseSchema; svg: string }
  | { kind: "failed"; schema: DatabaseSchema };

/** Pele は ER 図を出すときだけ要るので、ER 図を初めて出したときに読み込む。 */
const loadRenderer = () => import("./er-diagram").then(({ renderErDiagram }) => renderErDiagram);

/**
 * ER 図のテーブルを横に並べるか。単独の画面は、広い配置のときだけ横にする。
 * 記事の枠は、枠の幅が 768px 以上で、記事のウィンドウの高さが 500px 未満と知らされていないときに横にする。
 */
function useHorizontal(): boolean {
  const embedded = use(EmbeddedFrameContext);
  const mode = useLayoutMode();
  const narrowWidth = useNarrowWidth();
  const lowWindow = useStore(lowArticleWindowStore);
  return embedded ? !narrowWidth && !lowWindow : mode === "wide";
}

/** 読んだスキーマを ER 図の SVG にする。描いている間は、前に描けた SVG を残す。 */
function useDrawing(schema: DatabaseSchema | undefined, horizontal: boolean): Drawing | undefined {
  const [drawing, setDrawing] = useState<Drawing>({ kind: "drawing" });
  useEffect(() => {
    if (!schema) return;
    let current = true;
    void loadRenderer()
      .then((render): Drawing => ({ kind: "drawn", schema, svg: render(schema, { horizontal }) }))
      .catch((): Drawing => ({ kind: "failed", schema }))
      .then((next) => {
        if (current) setDrawing(next);
      });
    return () => {
      current = false;
    };
  }, [schema, horizontal]);
  return schema ? drawing : undefined;
}

/**
 * プロジェクトの DB のテーブルと、外部キーで結ばれたテーブルの間の線の ER 図。ビルドのときに作る Mermaid の SVG と同じく、Pele で描く。
 * スキーマは、テーブルの一覧と同じく、出している間だけ DB から読み、version が変わるたびに読み直す。読めないときは、前に描けた図を残す。
 * 図がペインより大きいときは、縮めずに縦と横に送る。記事の図と同じく、文字を小さくしないためである。
 */
export function ErDiagram({
  read,
  version,
  owner,
  inUse = false,
  paused = false,
}: {
  /** スキーマを読む。図を出している間、version が変わるたびに呼ぶ。 */
  read: () => Promise<SchemaResponse>;
  /** SQL を実行するか、DB を初期の状態に戻すたびに増える数。 */
  version: number;
  /** 読んだスキーマを覚える単位。テーブルの一覧と同じ値を渡す。 */
  owner: object;
  /** 別のタブが DB を使っている間は true にする。その理由を出し、前に描けた図は残す。 */
  inUse?: boolean | undefined;
  /** DB を戻すか起動し直す間は true にする。使えるようになったことによる読み直しを、終わってから行う。 */
  paused?: boolean | undefined;
}) {
  const state = useSchema(read, version, owner, inUse, paused);
  const schema = state.kind === "loaded" ? state.schema : undefined;
  const drawing = useDrawing(schema, useHorizontal());
  const empty = schema?.tables.length === 0;
  const svg = drawing?.kind === "drawn" && drawing.schema.tables.length > 0 ? drawing.svg : "";

  return (
    <section
      aria-label="ER 図"
      className={styles["root"]}
      data-element="ER 図"
      data-focus-ring="inset"
      data-testid="playground-code-er"
      // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- 縦と横に送る領域は、キーボードで送れるよう tabIndex={0} を付ける (WCAG 2.1.1)
      tabIndex={0}
    >
      {(state.kind === "loading" || (!empty && drawing?.kind === "drawing")) && (
        <Loading density="compact" label="ER 図を読み込んでいます" />
      )}
      {inUse && state.kind !== "loading" && (
        <p className={styles["muted"]}>DB を別のタブで使っているため、ER 図を読めません。</p>
      )}
      {!inUse && state.kind === "failed" && (
        <p className={styles["muted"]}>ER 図を読めませんでした</p>
      )}
      {empty && <p className={styles["muted"]}>テーブルがありません</p>}
      {!empty && drawing?.kind === "failed" && (
        <p className={styles["muted"]}>ER 図を描けませんでした</p>
      )}
      {!empty && svg !== "" && (
        // constraint: Pele は名前と型を SVG の文字として escape して書き出すので、HTML として差し込んでも要素は増えない
        // constraint: SVG の文字は既定で前後と続く空白を詰めるので、名前の空白を残すよう pre にする
        <div className={styles["drawing"]} dangerouslySetInnerHTML={{ __html: svg }} />
      )}
    </section>
  );
}
