# 広告とスポンサーを入れず、StackBlitz に問い合わせずに、unkernel へ移行するまで WebContainers を使う

## 決定

- fukuemon.dev に広告とスポンサーを入れず、運営者が収益を得ない形で、StackBlitz に問い合わせずに WebContainers を使う。
- 月 25,000 の API session を超えず、StackBlitz の表示を出す。
- この条件は、Node ペインの unkernel への移行が完了して `@webcontainer/api` を撤去するまでの暫定の制約とする。

## 理由（Why）

- WebContainers の Personal の「Non-commercial usage with attribution」と「Up to 25,000 API sessions per month」の条件に当たるようにするため。
- Commercial Usage のページは、ライセンスを「commercial, for-profit」の production の利用に求めており、運営者が収益を得ないことをこれに当たらない根拠にするため。

## 捨てた案とトレードオフ

- **不採用案:** StackBlitz に問い合わせ、返事を待ってから使う案は、返事が無いことがあり、ライセンスが要ると答えられると使えなくなるので採らない。
- **受け入れた制約:** 利用規約の 1.5(c) の「production or commercial」の読みでは、ライセンスなしの利用になり、StackBlitz が API の利用を止めることがある。
- **受け入れた制約:** 利用規約と Pricing Page が改訂されるたびに、1.5(c) と Personal の条件を読み直す。

## 見直す条件

- 広告かスポンサーを入れるときは、StackBlitz のライセンスを取るか WebContainers を差し替えるかを決め直す。
- StackBlitz が API の利用を止めたときは、実行環境を差し替える。
- Node の実行環境の `unkernel` への移行が完了し、`@webcontainer/api` を削除したときにこの ADR を廃止する。

## 関連

- [プレイグラウンドのコードの実行環境の Design Doc](../design/features/playground-code/DesignDoc.md)
- [Node の実行環境の Design Doc](../../packages/node-runtime/DesignDoc.md)
- [node-runtime-with-unkernel](../../packages/node-runtime/adr/node-runtime-with-unkernel.md)
- [LICENSE](../../LICENSE)
- [no-reader-identity](no-reader-identity.md)
- 出典: [StackBlitz Pricing](https://stackblitz.com/pricing#webcontainer-api)
- 出典: [WebContainers: Commercial Usage](https://webcontainers.io/enterprise)
- 出典: [StackBlitz Terms of Service](https://stackblitz.com/terms-of-service)
