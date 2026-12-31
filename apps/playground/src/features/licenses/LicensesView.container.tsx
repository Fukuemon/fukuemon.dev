import { Button, Link, PageLoading } from "@fukuemon/ui";
import { useEffect, useState } from "react";

import { SAMPLES } from "../../domain/samples/samples";
import { materialIdOf } from "../../domain/project/material-id";
import { PLAYGROUND_LIST_URL } from "../../shared/page-header/ListBackLink";
import { useThemedUrl } from "../../shared/theme/useThemeChoice";
import { LicenseLinks } from "./LicenseLinks.view";
import { type LicenseLoad, loadLicenseLinks } from "./manifest.adapter";
import { ALPINE_SOURCE_URL, isMaterialId } from "./manifest.logic";
import styles from "./LicensesView.module.css";

const SAMPLE_LIST_URL = "/licenses/";

const NODE_SAMPLES = SAMPLES.filter((sample) => sample.project.tool === "node");

/**
 * ライセンスのページの本体。material が無ければサンプルの一覧を、あれば教材のイメージのライセンスのリンクを出す。
 * 形に合わない material は読み込まず、値を画面に出さない。
 */
export function LicensesView({ material }: { material: string | null }) {
  if (material === null) return <SampleList />;
  if (!isMaterialId(material)) return <NotFound />;
  return <MaterialLicenses key={material} materialId={material} />;
}

function MaterialLicenses({ materialId }: { materialId: string }) {
  const [load, setLoad] = useState<LicenseLoad>();

  useEffect(() => {
    let isCurrent = true;
    void loadLicenseLinks(materialId).then((result) => {
      if (isCurrent) setLoad(result);
    });
    return () => {
      isCurrent = false;
    };
  }, [materialId]);

  if (load === undefined) return <PageLoading label="ライセンスの情報を読み込んでいます" />;
  switch (load.kind) {
    case "found":
      return (
        <>
          <p className={styles["text"]}>
            「{materialId}
            」の実行環境のイメージに含まれるソフトウェアのライセンスと、ソースコードの場所です。
          </p>
          <LicenseLinks links={load.links} />
          <Guides />
        </>
      );
    case "not-found":
      return <NotFound />;
    case "unavailable":
      return (
        <div
          className={styles["block"]}
          data-element="読み込み失敗の案内"
          data-testid="playground-licenses-load-failed"
        >
          <p className={styles["text"]}>ライセンスの情報を読み込めませんでした。</p>
          <Button
            data-element="読み込み失敗の「再読み込み」ボタン"
            data-kind="操作"
            data-testid="playground-licenses-retry"
            onClick={() => window.location.reload()}
            size="XS"
          >
            再読み込み
          </Button>
          <Guides />
        </div>
      );
  }
}

function NotFound() {
  return (
    <div
      className={styles["block"]}
      data-element="見つからない旨の案内"
      data-testid="playground-licenses-not-found"
    >
      <p className={styles["text"]}>指定した教材のライセンスの情報が見つかりません。</p>
      <Guides />
    </div>
  );
}

function Guides() {
  const listUrl = useThemedUrl(PLAYGROUND_LIST_URL);
  return (
    <ul aria-label="ほかのページ" className={styles["list"]}>
      <li>
        <Link
          data-element="「サンプルのライセンスの一覧」リンク"
          data-kind="操作"
          data-testid="playground-licenses-samples"
          href={SAMPLE_LIST_URL}
          isStandalone
        >
          サンプルのライセンスの一覧
        </Link>
      </li>
      <li>
        <Link
          data-element="「プレイグラウンドの一覧」リンク"
          data-kind="操作"
          data-testid="playground-licenses-list"
          href={listUrl}
          isStandalone
        >
          プレイグラウンドの一覧
        </Link>
      </li>
    </ul>
  );
}

function SampleList() {
  const listUrl = useThemedUrl(PLAYGROUND_LIST_URL);
  return (
    <>
      <p className={styles["text"]}>
        ブラウザの中の Node の実行環境は、次の教材ごとのイメージを使います。
      </p>
      <ul aria-label="教材ごとのライセンス" className={styles["list"]}>
        {NODE_SAMPLES.map((sample) => (
          <li key={sample.id}>
            <Link
              data-element={`「${sample.name}」のライセンスのリンク`}
              data-kind="操作"
              data-testid={`playground-licenses-sample-${sample.id}`}
              href={`${SAMPLE_LIST_URL}?material=${materialIdOf(sample.id)}`}
              isStandalone
            >
              {sample.name}
            </Link>
          </li>
        ))}
      </ul>
      <ul aria-label="ソースとほかのページ" className={styles["list"]}>
        <li>
          <Link
            data-element="「Alpine のソース」リンク"
            data-kind="操作"
            data-testid="playground-licenses-alpine-source"
            href={ALPINE_SOURCE_URL}
            isExternal
            isStandalone
          >
            Alpine のソース
          </Link>
        </li>
        <li>
          <Link
            data-element="「プレイグラウンドの一覧」リンク"
            data-kind="操作"
            data-testid="playground-licenses-list"
            href={listUrl}
            isStandalone
          >
            プレイグラウンドの一覧
          </Link>
        </li>
      </ul>
    </>
  );
}
