# ADR-0088: E2E を、開くアプリの `apps/<アプリ>/e2e` に置き、アプリの E2E が共有するものだけを `packages/e2e` に残す

## Status

承認

## Context

E2E のテストを、どのディレクトリに置くかを決める必要がある。

- 今のサイトの E2E は、workspace の package の `packages/e2e`（`@fukuemon/e2e`）にある。14 本の spec は、どれもサイト（`apps/web`）のページを開く。
- E2E のディレクトリの分け方（`tests/` の下の `specs`、`selectors`、`widgets`、`fixtures` など）は、buddy と同じにしている。
  - ADR-0029: [リポジトリの構成を buddy に合わせ、文書を `docs/` に置く](0029-repository-layout-like-buddy.md)
- 字幕の関数（`tests/fixtures/caption.ts`）と E2E の lint の規則（`lint/`）は、サイトの画面に依らない。Playwright の config の、空きポートを選ぶ処理と録画の設定も、サイトの画面に依らない。
- プレイグラウンド（`apps/playground`）は、サイトと別のアプリで、別のホスト名で配信する。プレイグラウンドの E2E は、まだ無い。
  - ADR-0031: [サブドメインに分ける規則を決め、1 つのアプリを 1 つの Worker とホスト名に割り当てる](0031-subdomains-and-workers.md)
  - ADR-0046: [プレイグラウンドを Vite の React のアプリにし、コードを動かすツールを `/code/` の 1 つの画面にまとめ、使う実行環境を search params で選ぶ](0046-playground-code-screen-and-urls.md)
- カタログの E2E は、`packages/ui/e2e` にある。
- `packages/` にモジュールを増やすのは、2 つ以上の消費者が実在するときか、消費する側と別の理由で変わるときである。
  - ADR-0003: [pnpm workspace の monorepo とし、package の境界を最初から物理的に分ける](0003-monorepo-and-vite-plus.md)

## Decision

- E2E は、開くアプリの `apps/<アプリ>/e2e` に置く。サイトの E2E は `apps/web/e2e`、プレイグラウンドの E2E は `apps/playground/e2e` である。共有するファイルを動かさずに済み、プレイグラウンドの E2E は置き場を足すだけで済むためである。1 つの package の config が、2 つのアプリの配信を扱うことも無い。
- `packages/e2e` には、どのアプリの E2E も使うものだけを残す。字幕の関数、E2E の lint の規則、Playwright の設定の共通の関数である。全てを `apps/web/e2e` に移して `packages/e2e` を消すと、プレイグラウンドの最初の E2E を足すときに、字幕の関数と lint の規則をもう一度動かすことになるためである。プレイグラウンドの E2E を足すと、`packages/e2e` を使う側は 2 つになる見込みである。
- アプリをまたぐテストは、最初に開くアプリの E2E に置く。
- カタログの E2E（`packages/ui/e2e`）は動かさない。

## Considered Options

| 選択肢                                                                                                            | 強み                                                                                                                           | 弱み                                                                                                                                                      |
| ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **採用:** `apps/<アプリ>/e2e` をアプリの package の中のディレクトリにし、共有するものを `packages/e2e` に残す     | 共有するファイルを動かさずに済み、プレイグラウンドの E2E は置き場を足すだけで済む。カタログの `packages/ui/e2e` と同じ形になる | アプリの tsconfig、Tailwind の走査、knip、lint の設定に、E2E の扱いを足す。`@fukuemon/e2e` は、名前のまま、テストを持たない package になる                |
| `apps/<アプリ>/e2e` に置き、共有するものを新しい名前の package に置く                                             | package の名前から、テストを持たないことが分かる                                                                               | 共有するファイルも動かす。package を 1 つ足す                                                                                                             |
| 全てを `apps/web/e2e` に移して `packages/e2e` を消し、共有するものはプレイグラウンドの最初の E2E を足すときに出す | プレイグラウンドの E2E を足すまで、使う側が 1 つの package を持たずに済む                                                      | プレイグラウンドの最初の E2E を足すときに、字幕の関数と lint の規則をもう一度動かす                                                                       |
| `apps/<アプリ>/e2e` を、それぞれ workspace の package にする                                                      | Playwright と型の依存を、アプリの依存から分けられる                                                                            | アプリの Tailwind と `astro check` は、ディレクトリを走査するので、package を分けても E2E を外す設定が要る。workspace の package と CI の filter が増える |
| アプリの隣の `apps/<アプリ>-e2e` に置く                                                                           | アプリの tsconfig、Tailwind、ビルドの入力から外れる                                                                            | `apps/` に、配信しないディレクトリが並ぶ                                                                                                                  |
| 今のまま `packages/e2e` に全てのアプリの E2E を置く                                                               | 置き場を動かさない                                                                                                             | 1 つの package の config が、サイトとプレイグラウンドの 2 つの配信を扱う                                                                                  |

## Consequences

### Positive

- プレイグラウンドの E2E を足すときに、`apps/web/e2e` を動かさずに済む。
- 字幕の関数と E2E の lint の規則の写しは、アプリの E2E の間で 1 つに保てる。

### Negative

- アプリの tsconfig、Tailwind の走査、knip、lint の設定に、E2E の扱いを足す。
- E2E の置き場が、buddy の `packages/e2e` と違う。
- 字幕の関数の写しは、`packages/e2e` と `packages/ui/e2e` の 2 つに残る。
- プレイグラウンドの E2E を足すまで、`packages/e2e` を使うのはサイトの E2E の 1 つだけである。その間は、ADR-0003 の「2 つ以上の消費者が実在する」に当たらない。
