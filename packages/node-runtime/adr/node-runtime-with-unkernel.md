# Node と npm の実行環境を unkernel（v0.3 系）へ寄せて最適化する

## 決定

- Node と npm の実行環境を `unkernel`（v0.3 系）へ寄せて最適化する路線とする。
- 実行環境 API の呼び出しを 1 つのモジュールに閉じ、`NodeRuntime` の store と関数だけを公開する。
- イメージは Cloudflare R2 から Range で配り、ワークスペースの書き込みは 9p を避けてゲスト内 FS（tmpfs または OPFS の永続ディスク）へ直接行う。
- JSPI 非対応ブラウザでは `checkSupport()` で案内を出す。
- 次の最適化と検証は、段階的に実測で確認しながら移行する。
  - プロキシでの `Accept` 補完とキャッシュ、`cpus` 2〜4、よく使う `node_modules` の EROFS 焼き込み、Vite の `optimizeDeps` 事前生成、起動済みスナップショット、ゲスト内書き込みによる HMR。
  - Cookie を含む認可コードフローと複数プロセス分離。
- 移行が完了するまでは、現行の `src/webcontainer/` の実装を保つ。

## 理由（Why）

- 将来の拡張性を確保するため。
- 完全 OSS と自己配信により、外部 CDN と商用利用規約への依存を解消するため。
- シェルのペインと実行環境を単一のランタイムへ統合するため。

## 捨てた案とトレードオフ

- **不採用案:** WebContainers を保つ案は、将来の拡張性とライセンス制約の解消を優先して退ける（旧 `webcontainers.md` から置換）。
- **不採用案:** 自作のブラウザ内 OS（Progate の BrowserOS のように TypeScript 製カーネルと Wasm 直実行・エミュレータを組む方式）は、構築と保守の負担が大きく今は作らないが、将来の選択肢に残す。
- **不採用案:** BrowserPod 4.x は、プレビューの Edge 依存と公式 CDN 依存が完全独立配信の方針と衝突するため採らない。
- **受け入れた制約:** JSPI 非対応ブラウザ（約 20%）では起動できないため、`checkSupport()` で案内を出す。
- **受け入れた制約:** ユーザー空間の CPU エミュレーションによる速度制約が残るため、各最適化の見込み効果は実装前に実測で確認する。
- **受け入れた制約:** カーネルとゲスト部品は GPL-2.0-only のため、自己配信時のライセンス帰属を整備する。

## 見直す条件

- 各最適化を実測した結果、学習体験として成り立つ速度や、Cookie を含む認可コードフローと複数プロセス分離を満たせないと分かったときは、自作のブラウザ内 OS や他ランタイムを含め実行環境を選び直す。
- ブラウザの JSPI 対応状況や `unkernel` 上流の仕様（9p の `inotify`、worker モードのカスタムネット、分割配信）が大きく変わったときは、構成を見直す。

## 関連

- [Node の実行環境](../DesignDoc.md)
- [プレイグラウンドのコードの実行環境の Design Doc](../../../docs/design/features/playground-code/DesignDoc.md)
- [コードベースの境界と依存規約](../../../context/codebase/boundaries.md)
- [runtime-files-outside-workdir](runtime-files-outside-workdir.md)
- [shell-pane-with-unkernel](../../../docs/adr/shell-pane-with-unkernel.md)
- [webcontainers-license](../../../docs/adr/webcontainers-license.md)
- [cross-origin-isolation-scope](../../../docs/adr/cross-origin-isolation-scope.md)
- [runtime-packages-and-bridge](../../../docs/adr/runtime-packages-and-bridge.md)
