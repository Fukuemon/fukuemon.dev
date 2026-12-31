# fukuemon.dev

技術記事とハンズオンを 1 つのサイトで公開する個人サイト。  
ハンズオンは手順に区切られ、進捗が残り、ブラウザ内で実際にコードが動く。

https://fukuemon.dev

読んで分かった気になる段階と、動かして分かる段階のあいだを埋めることを狙う。  
読者アカウントを持たず、サーバー側の永続状態も持たない。  
誰のどの課題を解くか（Why / What）は [docs/PRD.md](docs/PRD.md) に、どう作るか（How）は [docs/design/DesignDoc.md](docs/design/DesignDoc.md) にある。

## Setup

必要なツールと準備の手順は [CONTRIBUTING.md](CONTRIBUTING.md) の Prerequisites と Setup にある。

## Running

| コマンド               | 用途                                       |
| ---------------------- | ------------------------------------------ |
| `pnpm run dev`         | 開発サーバー                               |
| `pnpm run build`       | ビルド（Astro。`vp run` でキャッシュする） |
| `pnpm run check`       | 品質チェック一式                           |
| `pnpm run infra:check` | Terraform の書式と構文（Terraform が必要） |

`check` で実行するチェックと順序は、ルートの `package.json` の `check` にある。  
`infra:check` は Terraform を必要とするため、`pnpm run check` には含めない。  
CI の Check workflow では別の step として先に実行する。

## Deployment

- 管轄の分担、deploy と apply の条件、credential の配置先: [context/operations.md](context/operations.md)
- 基盤の構成と、deploy と apply の流れ: [docs/guide/infrastructure.md](docs/guide/infrastructure.md)
- 基盤を構築する手順と apply の手順: [infra/README.md](infra/README.md)
- 判断の理由: [terraform-wrangler-boundary](docs/adr/terraform-wrangler-boundary.md)

## Documentation

pnpm workspace の monorepo。  
package とディレクトリの境界は [context/codebase.md](context/codebase.md#module-boundaries) に、使うツールと役割とバージョンの所在は [context/tech-stack.md](context/tech-stack.md) に、採否の理由は [docs/adr/](docs/adr) にある。

| 知りたいこと                     | 読む場所                                                                       |
| -------------------------------- | ------------------------------------------------------------------------------ |
| Why / What                       | [docs/PRD.md](docs/PRD.md)                                                     |
| 全体像                           | [docs/design/DesignDoc.md](docs/design/DesignDoc.md)                           |
| 機能ごとの設計                   | 対象のコードの隣の `DesignDoc.md`。一覧は [context/index.md](context/index.md) |
| コードと文書の規約、運用の決まり | [context/](context/)                                                           |
| 判断とその代替案                 | [docs/adr/](docs/adr)                                                          |

迷ったら Design Doc から読む。  
内容が食い違ったときは、取り決めは context を、構成と処理の流れは Design Doc を、判断とその理由は ADR を正とする。

## License

コードと記事の本文は、どちらも [MIT License](LICENSE) で公開する。  
署名の輪郭（`packages/ui/src/sign/sign.svg`）は、書体 Great Vibes から取り出したもので、SIL Open Font License 1.1 に従う。  
著作権表示は「Copyright 2015 The Great Vibes Pro Project Authors」で、全文は [OFL.txt](packages/ui/src/sign/OFL.txt) にある。
