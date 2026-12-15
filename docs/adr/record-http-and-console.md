# HTTP の流れとコンソールを、実行環境の中の preload とプレビューのスクリプトで記録し、記録の行を端末に出さない

## 決定

- HTTP の流れと Node のコンソールは実行環境の中の preload で、プレビューのコンソールはプレビューのスクリプトで集める。
- preload は、記録を固定のプレフィックスを付けた 1 行の JSON にして、プロセスの出力に出す。
- 端末には、記録の行を除いた出力だけを出す。
- 記録の行を抜き出す処理は、WebContainers の API を呼ぶモジュールの外に置く。

## 理由（Why）

- ブラウザからサーバーへの通信と、サーバーの間の通信の両方を取れる場所は、実行環境の中の preload だけである。
- 訪問者の端末が、記録の JSON で埋まらない。
- 実行環境を差し替えるときに、記録の仕組みを作り直さずに済む。

## 捨てた案とトレードオフ

- **不採用案:** HTTP をツールのページで記録する案は、WebContainers にページで通信を受ける場所がなく、サーバーの間の通信を取れないので採らない。
- **不採用案:** コンソールを作らずに端末の出力だけを出す案は、ログレベルで絞り込めず、オブジェクトを開いて中を見られないので採らない。
- **受け入れた制約:** 訪問者のプログラムがプレフィックスで始まる行を出すと、その行は端末に出ない。
- **受け入れた制約:** 訪問者のコードが `http` か `console` を書き換えると、記録が欠ける。

## 見直す条件

- Node の実行環境が、プロセスの出力を使わずに記録をページへ渡す手段を持つようになったとき。

## 関連

- [Node の実行環境](../../packages/node-runtime/DesignDoc.md)
- [プレイグラウンドのコードの実行環境](../design/features/playground-code/DesignDoc.md)
- [runtime-packages-and-bridge](runtime-packages-and-bridge.md)
- [packages/node-runtime/src/record-lines.ts](../../packages/node-runtime/src/record-lines.ts)
