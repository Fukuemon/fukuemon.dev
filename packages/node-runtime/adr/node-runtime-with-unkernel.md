# Node と npm の実行環境を unkernel（v0.3 系）へ寄せて最適化する

## 決定

- Node と npm の実行環境を `unkernel`（v0.3 系）へ寄せて最適化する路線とする。
- 実行環境 API の呼び出しを 1 つのモジュールに閉じ、`NodeRuntime` の store と関数だけを公開する。
- イメージは Cloudflare R2 から Range で配り、ワークスペースの書き込みは 9p を避けてゲスト内 FS（作業ディレクトリは tmpfs、`node_modules` の書き込みは OPFS の永続ディスク）へ直接行う。
- イメージは、教材をまたいで共有する OS の `pruned.erofs` と、教材ごとの `nm-pb.erofs` の 2 ディスクにする。
- `nm-pb.erofs` は、`node_modules` と Vite の依存の事前バンドル（`node_modules/.vite`）を含めた読み取り専用の EROFS にする。
- `node_modules` への書き込みは、`redirect_dir=on` の overlay で OPFS の永続ディスクに受ける。
- `nm-pb.erofs` は、musl の `libc` を付けた `package-lock.json` から、`--ignore-scripts` で作る。
- 実行時の `npm install` にも `--ignore-scripts` を付け、registry の応答は Edge でキャッシュする。
- 訪問者のファイルの正は IndexedDB に置き、作業ディレクトリは永続ディスクに置かない。OPFS の永続ディスクは、イメージから作り直せる派生物として扱う。
- イメージの版が変わったときは、古い OPFS のディスクを使わずに破棄する。
- JSPI 非対応ブラウザでは `checkSupport()` で案内を出す。
- 起動の設定は `unkernel-smp.wasm`（Brotli で配信）、`cpus=4`、強い `ETag` と `Last-Modified`、`cacheTurns: true` にする。
- 移行が完了するまでは、現行の `src/webcontainer/` の実装を保つ。
- 次の検証は、段階的に実測で確認しながら移行する。
  - Cookie を含む認可コードフローと複数プロセス分離。

## 理由（Why）

- 将来の拡張性を確保するため。
- 完全 OSS と自己配信により、外部 CDN と商用利用規約への依存を解消するため。
- シェルのペインと実行環境を単一のランタイムへ統合するため。
- `node_modules` を含め、自動の `npm install` を省くと、20 Mbps の初回描画が約 11 秒（45.0 秒から 34.2 秒）、無制限の初回描画が約 13 秒（27.7 秒から 14.7 秒）短くなるため。
- OS を教材間で共有すると、教材ごとの配信は 13.7 MB で済むため。
- OS と `node_modules` を別のディスクにすると、overlay に `redirect_dir=on` を付けられ、`node_modules` の下のディレクトリを `rename(2)` できるため。
- 作業ディレクトリを永続ディスクに置かないと、IndexedDB に保存しないシークレットのファイルが、OPFS に残らず、ディスクを破棄しても訪問者のファイルを失わないため。

## 捨てた案とトレードオフ

- **不採用案:** WebContainers を保つ案は、将来の拡張性とライセンス制約の解消を優先して退ける（旧 `webcontainers.md` から置換）。
- **不採用案:** 自作のブラウザ内 OS（Progate の BrowserOS のように TypeScript 製カーネルと Wasm 直実行・エミュレータを組む方式）は、構築と保守の負担が大きく今は作らないが、将来の選択肢に残す。
- **不採用案:** BrowserPod 4.x は、プレビューの Edge 依存と公式 CDN 依存が完全独立配信の方針と衝突するため採らない。
- **不採用案:** 起動済みスナップショットの復元は、20 Mbps の初回描画が 50.8 秒で、`node_modules` を含めたイメージの 34.2 秒より遅いので採らない。
- **不採用案:** OPFS の永続ディスクを付けたスナップショットは、別のブラウザプロファイルで復元が拒否されるので採らない。
- **不採用案:** `node_modules` を読み取り専用のディスクへ向ける symlink は、ゲストの Node がモジュールの実体のパスから依存を探して `ERR_MODULE_NOT_FOUND` になり、Vite が起動しないので採らない。
- **不採用案:** `Accept` の補完と Edge キャッシュだけで毎回 `npm install` を流す案は、20 Mbps の初回描画が 45.0 秒で、`node_modules` を含めたイメージより約 11 秒遅いので採らない。
- **不採用案:** OS と `node_modules` を 1 つにまとめた単一イメージは、ルートの overlay で `rename(2)` が `EXDEV` で失敗し、教材ごとに OS も複製するので採らない。
- **受け入れた制約:** JSPI 非対応ブラウザ（約 20%）では起動できないため、`checkSupport()` で案内を出す。
- **受け入れた制約:** ユーザー空間の CPU エミュレーションによる速度制約が残るため、各最適化の見込み効果は実装前に実測で確認する。
- **受け入れた制約:** カーネルとゲスト部品は GPL-2.0-only のため、自己配信時のライセンス帰属を整備する。
- **受け入れた制約:** 依存の更新と脆弱性の修正のたびに、教材ごとにイメージを作り直して配信する。
- **受け入れた制約:** イメージの版が変わると、訪問者の OPFS のディスクに入れた追加のパッケージは破棄され、起動時の `npm install` で入れ直す。
- **受け入れた制約:** 同じページの再起動でも、古い世代のディスクを消すので、追加で入れたパッケージは再起動のたびに入れ直す。
- **受け入れた制約:** Vite のサーバーが応答するまでの約 7.4〜7.9 秒（無制限）は、どの構成でも残る。

## 見直す条件

- 各最適化を実測した結果、学習体験として成り立つ速度や、Cookie を含む認可コードフローと複数プロセス分離を満たせないと分かったときは、自作のブラウザ内 OS や他ランタイムを含め実行環境を選び直す。
- ブラウザの JSPI 対応状況や `unkernel` 上流の仕様（9p の `inotify`、worker モードのカスタムネット、分割配信）が大きく変わったときは、構成を見直す。
- 教材の数が増え、教材ごとの `nm-pb.erofs` の作り直しと配信が運用の負担になったときは、OS と `node_modules` を 1 つにまとめる構成や、実行時の `npm install` を決め直す。

## 関連

- [Node の実行環境](../DesignDoc.md)
- [プレイグラウンドのコードの実行環境の Design Doc](../../../docs/design/features/playground-code/DesignDoc.md)
- [コードベースの境界と依存規約](../../../context/codebase/boundaries.md)
- [runtime-files-outside-workdir](runtime-files-outside-workdir.md)
- [preview-on-sibling-origin](preview-on-sibling-origin.md)
- [shell-pane-with-unkernel](../../../docs/adr/shell-pane-with-unkernel.md)
- [webcontainers-license](../../../docs/adr/webcontainers-license.md)
- [cross-origin-isolation-scope](../../../docs/adr/cross-origin-isolation-scope.md)
- [runtime-packages-and-bridge](../../../docs/adr/runtime-packages-and-bridge.md)
- [node-runtime-boot](../../../apps/playground/adr/node-runtime-boot.md)
- [save-visitor-files](../../../apps/playground/adr/save-visitor-files.md)
