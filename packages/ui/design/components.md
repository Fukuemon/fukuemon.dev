# fukuemon.dev のデザインシステムのコンポーネントとパターン

この文書は [デザインシステムの文書](../DESIGN.md) の一部で、コンポーネントとパターンの使い方の規則を書く。  
props と振る舞いは書かない。  
`src/base/`、`src/case/` のコードとカタログを参照先にする。  
DADS の指針から外れる規則は、その規則の隣に DADS が求めることと外れる理由を書く。

## コンポーネント

この文書で「プレイグラウンドの作業画面」と呼ぶのは、実装済みのコードを動かす画面と、未実装の図（draw.io、Excalidraw）およびスライドのエディタである。  
公開するスライドと記事に埋め込んだスライドは含めない。

コンポーネントは BCD Design で分類し、`packages/ui` には Base（`src/base/<名前>/`）と Case（`src/case/<名前>/`）だけを置く。  
ドメインを持つコンポーネントのうち、サイトの帯と記事の一覧の行は `apps/web` の `features/<機能>/` に、プレイグラウンドの画面の配置は `apps/playground/src/` の関心ごとのディレクトリに置く。  
見た目は `variant` のような props で変え、呼び出す側から `className` で上書きしない。  
DADS にないコンポーネントは、WAI-ARIA Authoring Practices Guide（APG）のパターンのキーボード操作に従う。

- 出典: [BCD Design によるコンポーネントの分類](https://qiita.com/misuken/items/19f9f603ab165e228fe1)
- 出典: [WAI-ARIA Authoring Practices Guide](https://www.w3.org/WAI/ARIA/apg/patterns/)

### Button

- 使う場面: 実行やファイル操作のように、画面の中で何かを起こす操作。  
  記事のコピーボタンは Expressive Code が描く。
- 使わない場面と、代わりに使うもの: ほかのページへ移るときは `Link`。  
  文字を持たない小さな操作は `IconButton`。
- 変種: `primary`、`secondary`、`danger` と、大きさの `M`、`S`、`XS`、丸い形の `shape`（`pill`、`narrow-pill`）。
  - `XS` は 28px で、プレイグラウンドの作業画面のコンポーネントだけに使う。  
    タッチ端末（`pointer: coarse`）では見た目を 32px にし、押せる領域を見た目の外まで 44px に広げる。
    - apps/playground の ADR: [dense-text-and-targets](../../../apps/playground/adr/dense-text-and-targets.md)
  - DADS の文字だけのボタンは持たない。  
    文字だけの操作は `Link` か `IconButton` で足りるため。
  - `danger` は、ファイルの削除のようにデータを失う操作を確定するボタンに使う。  
    DADS のボタンにはこの種類がない。
  - `primary` は、1 つの画面かダイアログに 1 つまでにする（`PRIMARY-ACTION-ONE`）。
  - 丸い形の `shape` は、省くと丸い形にしない。
    - `pill`: どの幅でも角を `--app-radius-pill` にし、色を変えない。  
      プレイグラウンドの「実行」が使う。
    - `narrow-pill`: 幅 48rem 未満で祖先に `data-narrow-layout` があるときだけ丸い形にし、プレイグラウンドの「差分」と「保存」が使う。  
      角を `--app-radius-pill`、枠を `--app-color-border` の内側 1px、文字を `--app-color-text` にする。
    - 押された状態と無効の色と枠は、丸い形より優先する。  
      `XS` の角より丸い形の角が優先する。
- 状態: デフォルト、hover（`primary` と `danger`）、押している間、押された状態（`secondary`）、フォーカス、無効、読み込み中。  
  読み込み中はクリックを受け付けない。
  - 押している間は面を濃くし、離すと文字の色の墨がにじんで消える。  
    無効と読み込み中のときは、どちらも出さない。
  - 押された状態は専用の props を持たず、`secondary` に標準の `aria-pressed="true"` を渡して表す。  
    面と枠を `--app-color-text`、文字を `--app-color-surface` にする。
  - ハイコントラストでの押された状態は、塗りと枠を `--app-forced-on`、文字を `CanvasText` にする。  
    無効と重なったときは、無効の見た目を優先する。
  - 読み込み中の `primary` と `danger` のボタンは、hover で色を変えない。  
    押せない間に、押せるように見せないため。
  - 無効のときに押せない理由の示し方: 無効は `aria-disabled` で表し、フォーカスを受けたまま押せなくする。  
    押せるようにする条件の文をボタンの近くに出し、`aria-describedby` でボタンに結び付ける。  
    送信中と読み込み中は、条件の文を出さず、待ちの印だけを出す。
  - 読み込み中の印は、ラベルを隠し、3 つの点が左から順に薄くなる形で示す。  
    DADS のプログレスインジケーターは円を使うが、3 つの点は動きを減らす設定で止まっても「…」と読めるため。  
    ボタンの幅は変わらない。
- 内容の制約: 子の文がボタンの名前になる。  
  読み込み中も、文は隠すだけで名前に残る。
- キーボード: Enter キーと Space キーで押す。

### IconButton

- 使う場面: タイトルの右の操作、再読み込み、閉じるのように、印だけで意味が伝わる小さな操作。
- 使わない場面と、代わりに使うもの: 印だけで意味が伝わらない操作は、文を持つ `Button`。
- 変種: 密度の `default`（44px）と `compact`（28px）。
  - `compact` はプレイグラウンドの作業画面のコンポーネントだけに使う。  
    タッチ端末（`pointer: coarse`）では見た目を 32px にし、押せる領域を見た目の外まで 44px に広げる。
    - apps/playground の ADR: [dense-text-and-targets](../../../apps/playground/adr/dense-text-and-targets.md)
- 状態: デフォルト、hover、フォーカス、無効。
- 内容の制約: `label` を必ず渡す。  
  `label` が読み上げの名前になる。
- キーボード: Enter キーと Space キーで押す。

### Link

- 使う場面: 画面の文の中のリンクと、シリーズ詳細の記事タイトルのように文中に置かないリンク。  
  記事本文の Markdown のリンクは `apps/web` の CSS が描く。
- 使わない場面と、代わりに使うもの: 画面の中で何かを起こす操作は `Button`。  
  記事一覧の行は、行全体を 1 つの `<a>` にするため使わない。
- 変種: 内部と、`isExternal` の外部。  
  外部リンクは新しいタブで開き、読み上げに「（新しいタブで開く）」を足す。
  - 文中に置かないリンクには `isStandalone` を付け、左右を空けない。  
    見出しや帯と左端をそろえるため。
  - 行の中身がリンクの文字だけの一覧のリンクには、`isStandalone` に加えて `isLargeTarget` を付ける。  
    押せる領域を 44×44 CSS px 以上に広げ、下線と罫は中の文字に引く。
- 状態: デフォルト、hover、フォーカス、訪問済み。
  - hover で、下線の下に 2px の罫を左から 1 回引く。  
    文中のリンクが折り返したときは、1 行目から順に全ての行に引く。
  - 文中に置かないリンクを flex の子にして折り返したときは、罫は最後の行の下にだけ、リンクの幅で出る。
  - フォーカスの表示は外へ 4px 広がるため、文中のリンクだけ左右を 6px 空け、前後の文字に重ねない。
  - `isLargeTarget` のリンクのフォーカスの表示は、押せる領域のボックス（44×44 CSS px 以上）に引く。  
    文字の幅が 44px に満たない名前では、文字の右に空きができる。
  - 訪問済みのリンクは色で分けない。  
    DADS は訪問済みの色を分けるが、旧サイトと同じく内部リンクの色を 1 つに保つため。
- 内容の制約: `href` を必ず渡す。
  - `isLargeTarget` のリンクの文字は、折り返さない短い名前にする。  
    折り返すと、罫が最後の行の下にだけ出る。
- キーボード: Enter キーで移る。

### LinkRow

- 使う場面: 一覧から別の画面を開くリンクに、名前と 1〜2 文の説明を添えて並べるとき。  
  使う技術の名前を添えてもよい。  
  プレイグラウンドの一覧のサンプルが当たる。
- 使わない場面と、代わりに使うもの: 説明の無い一覧は `Link`。  
  記事一覧は、行全体を 1 つのリンクにした行で並べる。  
  画面の中で何かを起こす操作は `Button`。
- 構造: 行全体を 1 つのリンクにし、中に名前、説明、技術の名前を置く。  
  技術の名前（`technologies`）を渡すと、見た目は名前の右に並べ、入りきらないときは名前の下へ折り返す。  
  読み上げの名前は、名前、説明、技術の名前の順につながる。
  - 下に `border` の 1px の罫を引き、面、影、角丸は付けない。  
    最小の高さは 2.75rem、内側の余白は上下 `--app-space-sm`・左右 `--app-space-xs`、要素の間は縦 `--app-space-2xs`・横 `--app-space-md` にする。
  - 名前は `--app-text-course-title-*` の見出しの書体でリンクの色（`link`）にする。  
    説明は `text-secondary` で `--app-text-caption-size`（行高 `--app-text-notice-panel-line-height`）にする。
  - 技術の名前は `StatusBadge` を使わず、`text-secondary` の `--app-text-font-mono`（`--app-text-compact-*`）の文字で、間を `--app-space-sm` にして折り返して並べる。  
    並びの前に、画面に出さない「使う技術:」を置く。  
    ブランドのロゴは出さない。  
    React と Node.js の商標の方針は、許可なしに名前だけを使うことを認めるため。
  - 並べるときは、一覧の上端に `border` の 1px の罫を引き、幅 56.25rem 未満は 1 列、幅 56.25rem 以上は 2 列（列の間は `--app-space-xl`）にする。  
    行の高さは同じ段の中でそろう。
- 状態: デフォルト、hover、フォーカス。
  - hover（`@media (hover: hover)` の中だけ）では、名前に 2px の下線を引く。  
    面の色、影、罫は変えない。
  - フォーカスの表示は、行のボックスに `data-focus-ring="outer"` で引く。
  - ハイコントラストでは、行の罫と一覧の上の罫を `CanvasText` にする。
- 内容の制約: `href`、`title`、`description` を必ず渡す。  
  説明は 1〜2 文にする。
- キーボード: Enter キーで移る。

### Tabs

- 使う場面: エディタのファイルのタブ、狭い画面での 2 つのペインの切り替え、コードを動かす画面のペインの切り替え（端末とコンソールと HTTP の流れ、端末のプロセス）。
- 使わない場面と、代わりに使うもの: 内容を開いて閉じるだけなら `Disclosure`。  
  ページを移るなら `Link`。
- 変種: パネルの余白の `padded` と `flush`。  
  タブごとの `closable`。
  - `start` に渡した操作（ファイル一覧の開閉ボタンなど）は、タブの並びの外の左に置く。  
    並びを横スクロールしても左に残り、Tab キーの順はタブの前になる。  
    タッチ端末（`pointer: coarse`）では、`start` の左の余白を 6px、右の余白を 8px にする。
  - `end` に渡した操作（`HelpButton`、端末を足すボタン）は、タブの並びの外の右に置く。  
    並びを横スクロールしても右に残り、入り切らないときは次の行の右端へ折り返す。  
    Tab キーの順はタブの後になる。  
    `start` か `end` を持つ帯は、タブの並びに 4rem の最小幅を持つ。
  - `hideBar` に `true` を渡すと、タブの並びと左右の操作を隠し、パネルだけを残す。  
    パネルは作り直さない。
  - `hideSelection` に `true` を渡すと、どのタブにも筆の線、選んだタブの面の色、選んだタブの文字の色を出さず、`aria-selected` も全て `false` にする。  
    `selectedId` のタブは Tab キーが止まる位置に残る。  
    パネルを畳む間に使う。
  - `band` に `subtle` を渡すと、タブの帯を `surface-pane-subtle` で塗り、選んだタブだけをペインの面にする。  
    プレイグラウンドの作業画面の `compact` のタブに使う。
  - `toastAvoid` に `bottom` を渡すと、タブの並び（`role="tablist"`）に `data-toast-avoid="bottom"` が付く。  
    帯の包みと `start`、`end` の操作には付かない。  
    指定しても見た目は変わらない。  
    画面の下の面に置くタブの列に使う。  
    プレイグラウンドの下の面のタブ、SQL だけの画面の「結果、ER 図」、上下の配置の「SQL の切り替え」に指定する。  
    `ToastViewport` はこの列を避ける。  
    浮かべた件数のボタンも `data-toast-avoid="bottom"` の要素を避ける。  
    使う側の配置では、浮かべた件数のボタンと下の面のタブは同時に出ない。
  - 書体の `labelFont`。  
    `code` はタブの文字を等幅にし、太さを標準にする。
  - 密度の `default` と `compact`（タブ 32px、閉じるボタン 28px、筆の線 3px）。  
    `compact` はプレイグラウンドの作業画面のコンポーネントだけに使う。  
    タッチ端末（`pointer: coarse`）では、タブを 44px にし、閉じるボタンの見た目を 32px、押せる領域を 44px にする。
    - apps/playground の ADR: [dense-text-and-targets](../../../apps/playground/adr/dense-text-and-targets.md)
- 状態: デフォルト、hover、フォーカス、選択。  
  選んだタブの下には、緑の筆の線を左から 1 回引く。
  - 例外として、幅 48rem 未満の狭い配置のファイルのタブ（`EditorFrame`、`band="subtle"` と `labelFont="code"`）では、選んだタブの上の 2 つの角を 6px で丸める。  
    下の線は筆の形にせず、左右 12px 空けた緑の 2px の直線にする。
  - 選んだタブが並びの外に隠れるときは、動きを付けずに並びの横位置だけをスクロールして見える位置にする。  
    全体が見えていれば動かさない。
  - 利用者が並びをスクロールした後は、選ぶタブか `revealKey` が変わるまでスクロールし直さない。  
    `revealKey` は、選んでいるタブを変えずに同じタブを示し直すときに変える。  
    例外として、並びの幅かタブの文が変わって、選んだタブに合わせた位置と利用者がスクロールした位置がどちらもスクロールできる範囲の端に収まったとき（全てのタブが並びに収まったときを含む）は、選んだタブが見える位置へ合わせ直す。  
    並びがいったん隠れて再び見えたときも合わせ直す。
  - 並びを押してから `click` が終わるまでは、並びをスクロールしない。  
    押し終わった後に、その時に選んでいるタブが見える位置へ合わせる。  
    利用者が並びを手動でスクロールしていれば合わせない。  
    `click` が来ないときに押し終わったとみなす条件は次のとおり。
    - マウスを離したとき
    - 指の操作が取り消されたとき
    - `contextmenu` が来たとき
    - 別の場所を次に押したとき
    - 指を離して 500ms 何も来ないとき
- 内容の制約: `label` をタブの並びの名前に渡す。
- キーボード: 左右の矢印キーで隣のタブへ移り、端から反対の端へ回る。  
  Home キーと End キーで端のタブへ移る。
  - DADS のタブには閉じるボタンがない。  
    エディタのファイルのタブは開いたファイルを閉じる操作が必要なため、閉じるボタンを足す。
  - 閉じるボタンはマウスで押すためのもので、読み上げと Tab キーの順から外す。  
    タブの並び（`role="tablist"`）の中に、タブ以外の操作を置けないため。  
    選んでいないタブの閉じるボタンをマウスの左ボタンで押しても、フォーカスは動かない。  
    選んでいるタブを閉じたときは、フォーカスを保つ対象にしない。
  - キーボードと読み上げでは、選んだタブで Delete キーを押して閉じる。  
    閉じられるタブは `aria-keyshortcuts="Delete"` を持つ。
  - マウスの中ボタンのクリックでも閉じる。  
    Ctrl+W はブラウザのタブを閉じるキーと衝突するため割り当てない。

### Dialog

- 使う場面: `ConfirmDialog` が組む確認と、プレイグラウンドの「キーの一覧」。  
  未実装の図とスライドのエディタでは、図とスライドの一覧にも使う。
- 使わない場面と、代わりに使うもの: 画面を止めずに知らせるだけなら `Notice`。  
  操作の一覧は `ActionMenu`。
- 変種: なし。
  - React を配らない Astro のページでは、`@fukuemon/ui/dialog-class-name` の `dialogClassNames` を使う。  
    開閉は呼ぶ側が持つ。
- 状態: 開いている、閉じている。  
  閉じると、開く前にフォーカスがあった要素へフォーカスを戻す。
  - `surface-raised` の面、1px の枠、4px の角、ずらした影で示す。  
    DADS のモーダルダイアログはより大きい角丸とぼかした影を使うが、罫線の版面と合わないため。
  - 開くと濃度を上げて出て、上端に墨の筆の線を 1 回引く。
  - 記事の埋め込み枠では、記事のバーより上の範囲の中央に置き、高さもその範囲に収める。
- 内容の制約: `title` を必ず渡す。  
  主のボタンは 1 つまでにする（`PRIMARY-ACTION-ONE`）。
- キーボード: Esc キーで閉じる。  
  開いている間、Tab キーのフォーカスはダイアログの中に留まる。

### ActionMenu

- 使う場面: ファイルとディレクトリの操作のメニュー。  
  プレイグラウンドのツールのページで、ヘッダに置く操作のメニュー（テンプレートを足す、ファイルを開く、書き出す）。  
  コードを動かす画面で、開いているサンプルを別のサンプルに切り替えるメニュー。
- 使わない場面と、代わりに使うもの: 操作が 1 つか 2 つなら、`Button` か `IconButton` を並べる。  
  選んでも読み直しや確認を起こさず、フォームの値として決まった値から選ぶなら `Select`。
- 変種: 項目ごとの `isDanger`。  
  データを失う操作の項目を赤くし、最後に並べる。
  - 開くボタンの「…」、アイコン（`icon`）、文字（`buttonText`）。  
    アイコンのボタンは渡した SVG を「…」の代わりに描き、名前を `label` にする。  
    文字のボタンは、今の値の文字と下向きの矢印を出し、ボタンの名前を見える文字にする。  
    幅が足りないと文字を省略する。
  - 項目ごとの `isChecked`。  
    渡した項目を `menuitemradio` にし、今のものに印を付ける。  
    印の無い項目にも印の幅を空ける。
  - 項目ごとの `href`。  
    同じタブで移るリンクの項目（`<a>`、`role="menuitem"`）にし、Enter キーと Space キーで移る。  
    `onSelect`、`isDisabled`、`isChecked` は一緒に渡さない。
  - 項目ごとの `group`（`id` と任意の `heading`）。  
    同じ `id` が続く項目を 1 つのまとまりにし、前の項目との間に線を引く。  
    `heading` があるときはまとまりの上に見出しを出して読み上げの名前にもする。
    - 見出しの余白は上下 `--app-space-2xs`、右 `--app-space-sm` にし、文字は `--app-text-caption-size` と `--app-text-caption-line-height` にする。  
      見出しの左端は下の項目の文字とそろえ、印の列があるメニューでは印の幅と間隔の分だけ右に寄せる。
    - `group` を持つメニューだけ、区切り線の上下に `--app-space-2xs` ずつ空ける。
  - 2 段目のメニュー（未実装）。  
    未実装のスライドのエディタの狭い配置の「…」のメニューの、「テーマ」と「テンプレート」に使う。
  - 配置の `end`（デフォルト）と `start`。  
    帯の左に置くボタンは `start` にし、メニューをボタンの左端にそろえる。
  - 密度の `default` と `compact`（ボタンと項目 28px）。  
    `compact` はプレイグラウンドの作業画面のコンポーネントだけに使う。  
    タッチ端末（`pointer: coarse`）では、ボタンの見た目を 32px、押せる領域を 44px にし、項目を 44px にする。
    - apps/playground の ADR: [dense-text-and-targets](../../../apps/playground/adr/dense-text-and-targets.md)
  - 開くボタンの大きさの `triggerSize`（`default` と `large`、デフォルトは `default`）。  
    `large` は `density` によらず、アイコンと「…」のボタンを 44×44px、文字のボタンを高さ 44px にする。  
    タッチ端末（`pointer: coarse`）でも、押せる領域を見た目の外へ広げない。  
    項目の大きさと文字は `density` の指定のままになる。
  - 開くボタンの文字の大きさと行高を決める `triggerFont`（`default` と `inherit`、デフォルトは `default`）。  
    `inherit` は `buttonText` の文字の大きさと行高を周りから引き継ぐ。  
    `buttonText` が無いときは何も変わらない。
  - 高さの上限の `maxBlockSize`。  
    CSS の値を渡すと、メニューの高さをその値に収め、超える分をメニュー内で縦スクロールする。  
    スクロールはページへ伝えない（`overscroll-behavior: contain`）。
    - 上限を渡したメニューの項目はフォーカスの輪を内側に引き（`data-focus-ring="inset"`）、渡さないメニューは外側に引く（`outer`）。  
      メニューが上限に収まるときも内側にする。
      - ADR: [inset-focus-ring](../adr/inset-focus-ring.md)
    - `maxBlockSize` は、プレイグラウンドの単独の PC の配置の帯の「…」だけに使う。
- 状態: 閉じている、開いている、項目の hover とフォーカス、項目の押せない状態（`isDisabled`）。  
  押せない項目も矢印キーでフォーカスを受ける。  
  選んでもメニューを閉じない。  
  開いている間にフォーカスのある項目が消えると、メニューを閉じて開くボタンへフォーカスを戻す。
- 内容の制約: `label` を開くボタンの名前に渡す。
- キーボード: 開くと最初の項目へフォーカスが移る。  
  上下の矢印キーで項目を移り、端から反対の端へ回る。  
  Home キーと End キーで端の項目へ移る。  
  Esc キーで閉じて開くボタンへフォーカスを戻し、Tab キーで閉じる。

### GlassSurface

- 使う場面: 操作の面にだけ使う透過ガラスの面。  
  スクロール時に出るヘッダーの帯、カプセル形の操作バー、浮くメニュー、引き上がる面の外側が当たる。
- 使わない場面と、代わりに使うもの: 本文を読む面や記事のカード、既存の `Dialog`・`ActionMenu`・`Toast` には使わない。  
  通常の重なる面は `surface-raised` と `border-field` と `--app-shadow-raised` を使う。
- 変種: 面の形を決める `shape`（`bar`、`pill`、`menu`、`sheet`）と、描く HTML 要素を決める `as`（`div`、`section`、`aside`、`nav`、`header`）。
  - 角丸は `bar` をなし、`pill` を高さの半分（`--app-radius-pill`）、`menu` を 20px（`--app-radius-menu`）にする。  
    `sheet` はスマホの上端を 26px（`--app-radius-sheet-mobile`）、幅 48rem 以上を 18px（`--app-radius-sheet`）にする。
  - React を配らない Astro のページでは、同じ CSS Modules とフォールバックを共有する `@fukuemon/ui/glass-surface-class-name` の `glassSurfaceClassName` を使う。
- 状態: 通常の透過表示と、不透明フォールバック、ハイコントラスト。
  - 通常は `--app-color-surface-glass` と `backdrop-filter: blur(var(--app-blur-glass))`（彩度強調なし）で描く。  
    影は `--app-shadow-glass-inset` と `--app-shadow-floating` を組にする。
  - 次のガラスを使えない条件では、不透明の `--app-color-surface-glass-solid` と `backdrop-filter: none` へ切り替える。
    - `backdrop-filter` 非対応
    - `prefers-reduced-transparency: reduce`
    - `prefers-contrast: more`
  - `prefers-contrast: more` では `border-field` の 1px 輪郭を手前に重ねて境界を強める。
  - `forced-colors: active` では背景を `Canvas` にし、ぼかしと影を外して `CanvasText` の 1px 枠を引く。
- 内容の制約: 面の内側の余白や配置は子要素側で扱う。  
  見た目の上書きを防ぐため `className` と `style` は受け取らない。
- キーボード: 自身は操作を持たない。  
  中に置くボタンやリンクがキーボード操作を担う。

### Popover

- 使う場面: ボタンに付く短い内容を、ボタンの下に開いて出す。  
  `HelpButton`、教材名の全文、「…」の保存の状態の説明が使う。
- 使わない場面と、代わりに使うもの: 操作の一覧は `ActionMenu`。  
  画面を止めて確認するときは `Dialog`。  
  開いたまま読み進める長い説明は `Disclosure`。
- 変種: 開くボタンの渡し方の `renderTrigger` と `externalTrigger`。
  - `renderTrigger` を渡すと、返したボタンを押すたびに開閉する。
  - `externalTrigger`（`node` と `find`）を渡すと、ほかの操作で開き、そのボタンを押すと閉じる。
- 状態: 閉じている、開いている。  
  開くと濃度を上げて出て、ボタンとの間を `--app-space-xs` 空け、ボタンの右端にそろえる。  
  幅と位置の違いは、使う側の `panelProps.className` が持つ。  
  最前面の層、追従、高さと幅の上限は持たず、これらは `HelpButton` だけが持つ。
- 内容の制約: `renderTrigger` か `externalTrigger` のどちらか一方を渡す。  
  開閉の状態は使う側が持つ。
- キーボード: 面の外を押すか、フォーカスが外へ出ると閉じる。  
  フォーカスがボタンか面の中にあるときの Escape キーで閉じ、ボタンへフォーカスを戻す。  
  変換中の Escape キーは扱わない。  
  面を押すとフォーカスが面へ移る。

### HelpButton

- 使う場面: 初めてのときだけ要る説明（エディタの操作キー）を、画面に常に出さずに置く。  
  画面仕様書の規則の「補足とヘルプ」の「?」のボタン。
- 使わない場面と、代わりに使うもの: 操作のたびに読む説明は、画面に 1 文で出す。  
  説明が長く、開いたまま読み進めるなら `Disclosure`。
- 変種: 密度の `default` と `compact`（ボタン 28px、説明の文字 13px）。  
  `compact` のボタンは、タッチ端末（`pointer: coarse`）では見た目を 32px にし、押せる領域を 44px にする。  
  説明を開く向きの `placement` は `bottom`（デフォルト）と `top` で、下にスペースが無い場所に置くときは `top` にする。  
  向きは自動では変わらない。
  - `compact` はコードを動かす画面のコンポーネントだけに使う。
  - apps/playground の ADR: [dense-text-and-targets](../../../apps/playground/adr/dense-text-and-targets.md)
- 状態: 閉じている、開いている、ボタンの hover とフォーカス。  
  説明の面と閉じ方は `Popover` を使う。  
  説明はボタンの右端にそろえて下に重ねる。  
  `placement` が `top` のときは上に重ねる。  
  `popover` を使えるブラウザでは、説明を最前面の層（`popover="manual"`）に出し、隣の要素に覆われない。  
  開いている間、最前面の層の説明はボタンの位置に追従する。  
  開いたままペインをスクロールしてボタンが見えなくなっても、説明は閉じず、最前面の層ではペインで切り取られずに残る。  
  `popover` を使えないバージョン（Chrome と Edge 111〜113、Firefox 114〜124、Safari と iOS 16.4〜16.7）では、ボタンを基準にした位置に説明を出し、例外は起こさない。  
  `popover` を使えないブラウザでは、文字を大きくすると説明が隣の要素に覆われることがある。  
  説明の幅は、ボタンの右端から見えている領域の左端までのスペースに収める。  
  拡大していないときは、説明の高さも開く向きの見えている領域のスペースに収める。  
  画面の端との間は `--app-space-xs` を空ける。  
  高さに入り切らないときは説明の中を縦スクロールする。  
  ピンチで拡大している間に開くと、高さの上限を付けず本来の高さで開き、拡大を戻すと高さの上限を付ける。  
  開いたまま画面の大きさが変わると上限を計算し直すが、ピンチで拡大している間は計算し直さない。  
  拡大していないときに開いてから拡大したときは、開いたときの上限が残る。
- 内容の制約: `label` をボタンの名前に渡す。  
  説明は 1〜2 文にする。  
  説明を読み上げでも常に伝えたいときは、呼ぶ側が同じ文を説明の要素（`aria-describedby`）にも置く。
- キーボード: Enter キーか Space キーで開閉する。  
  フォーカスがボタンか説明の中にあるときに Escape キーで閉じ、フォーカスをボタンへ戻す。  
  フォーカスが外へ出るか、説明の外を押しても閉じる。  
  外で押した Escape キーは扱わない。
  - 説明の中を押すと、フォーカスは説明へ移り、説明は閉じない。
  - 説明の中を縦スクロールできる間だけ、Tab キーで説明へフォーカスを移し、上下の矢印キーで縦スクロールできる。  
    中をスクロールする必要が無いときは、Tab キーでは入らない。

### TextField

- 使う場面: プレビューの URL の欄と、`SearchBox` の中の検索語の入力。
- 使わない場面と、代わりに使うもの: 検索語と候補を一緒に扱うなら `SearchBox`。
- 変種: 面と下罫の `boxed` と、下罫だけの `underline`。  
  補足（`description`）、見出しを画面に出さない `isLabelHidden`、必須の表示。
  - `boxed` は 4 辺の枠を持たず、薄い面（`surface-subtle`）と 1px の下罫（`border-field`）で欄を示す。  
    見た目の高さは 40px で、押せる領域は上下に 2px ずつ広げた 44px にする（`TARGET-SIZE`）。
    - DADS のインプットテキストは 4 辺の枠を使う。  
      運営者が、4 辺の枠は硬く見えるため面と下罫にすると決めた。
  - `boxed` の密度の `default` と `compact`（見た目も押せる領域も 28px）。  
    `compact` はプレイグラウンドの作業画面のコンポーネントだけに使う。  
    欄は、タッチ端末（`pointer: coarse`）では 44px にする。
    - apps/playground の ADR: [dense-text-and-targets](../../../apps/playground/adr/dense-text-and-targets.md)
  - `underline` は検索の欄だけに使う。  
    墨の下罫だけを引き、フォーカスすると緑の筆の線を左から 1 回引く。  
    DADS のインプットテキストは枠と標準のフォーカスの表示を使うが、運営者が検索の欄の和の感じを罫で出すと決めたため。  
    例外の理由は [Design Doc の「フォーカスの表示」](../DesignDoc.md#フォーカスの表示) にある（`FOCUS-ONE`）。
- 状態: デフォルト、hover（`underline`）、フォーカス、エラー、無効。
  - エラーのときに色のほかに示すもの: `boxed` は 2px の赤の下罫、`underline` は赤の罫にし、どちらも誤りの文と印を出す。  
    誤りの文は `aria-describedby` で欄に結び付け、`role="alert"` を付けない。
  - 無効のとき、`boxed` は面を `surface-disabled` にし、下罫を飾りの区切りの罫の色（`border`）に替える。  
    有効の欄より目立たせないため。  
    無効と誤りが重なったときも下罫は `border` の 1px にし、誤りの文は残す。
- 内容の制約: `label` を必ず渡す。  
  見出しを画面に出さないときも、`isLabelHidden` で読み上げに残す。  
  案内の文（placeholder）を見出しの代わりにしない。
- キーボード: 入力欄の標準の操作だけを持つ。

### Select

- 使う場面: コードを動かす画面で、決まった少ない値から 1 つを選ぶ欄。  
  SQL の結果の 1 ページの行数に使う。
- 使わない場面と、代わりに使うもの: 自由な文字を入れるなら `TextField`。  
  操作を選んで起こすなら `ActionMenu`。
- 変種: 密度の `default`（48px）と `compact`（28px）。
  - `compact` はコードを動かす画面のペインだけに使う。  
    `compact` も、タッチ端末（`pointer: coarse`）では 44px にする。
    - apps/playground の ADR: [dense-text-and-targets](../../../apps/playground/adr/dense-text-and-targets.md)
  - 欄の面は、コードを動かす画面のペインの面と同じ `surface-pane` にする。  
    `surface-pane` はコードを動かす画面の外では使わない（`PLAYGROUND-ONLY`）。
    - apps/playground の ADR: [flush-panes](../../../apps/playground/adr/flush-panes.md)
- 状態: デフォルト、フォーカス、無効。
- 内容の制約: `label` を必ず渡す。  
  見出しは欄の左に置き、`<label>` で欄に結ぶ。
- キーボード: ブラウザの `<select>` の操作に従う。

### Table

- 使う場面: SQL の結果と HTTP のヘッダ。  
  記事の表は `apps/web` の CSS が描く。
- 使わない場面と、代わりに使うもの: 並びの見た目を揃えるだけで、行と列の意味を持たない内容には使わない。
- 変種: 見出しのセルの `scope`（`col`、`row`）。
  - セルの寄せの `align`（`start`、`end`）。  
    数の列は `end` にして右にそろえる。
  - 密度には `default` と `compact` がある。  
    `compact` のセルの余白は上下を 2px、左右を 8px にする。  
    `compact` の `grid` では、セルの上下の余白を 4px にする。  
    `compact` はプレイグラウンドの作業画面のコンポーネントだけに使う。
    - apps/playground の ADR: [dense-text-and-targets](../../../apps/playground/adr/dense-text-and-targets.md)
  - 罫の `variant` の `default` と `grid`。  
    `default` は横の罫だけを引き、表を親の幅まで伸ばす。  
    HTTP のヘッダに使う。
  - `grid` はセルを縦と横の罫で区切り、見出しのセルを `surface-subtle` の面にし、表の幅を中身に合わせる。  
    SQL の結果のような、行と列を目で追うデータに使う。  
    行番号は行の見出しのセルに置き、太字にせず薄い文字で描く。  
    `compact` の `grid` は 1 行を 28.5px にする。
- 状態: デフォルトと、幅に収まらない表の枠のフォーカス。  
  幅に収まらない表は、右に続きがある間、枠の右端を `surface` の色で薄くする（`Table.module.css` の `.frame::after`。色は `--app-scroll-fade-bg`）。  
  `Table` は `surface` の面の上に置く。
- 内容の制約: `caption` を必ず渡す。  
  表のタイトルになり、横スクロールする枠の名前にもなる。
- キーボード: 幅に収まらない表は、Tab キーで枠にフォーカスし、左右の矢印キーで横スクロールする。

### StatusBadge

- 使う場面: HTTP の状態コード。
- 使わない場面と、代わりに使うもの: 押せる操作には使わない。  
  続いている状態は `NoticeCountButton` と `NoticePanel` を使う。  
  文で知らせるなら `Notice`。
- 変種: `neutral`、`info`、`success`、`warning`、`danger`。  
  HTTP の状態コードへの当て方は [Design Doc の「HTTP の流れの色」](../DesignDoc.md#http-の流れの色) にある。
  - 密度の `default` と `compact`（12px）。  
    `compact` はコードを動かす画面のコンポーネントだけに使う。
    - apps/playground の ADR: [dense-text-and-targets](../../../apps/playground/adr/dense-text-and-targets.md)
- 状態: なし（押せない表示）。
- 内容の制約: `label` を必ず渡す。  
  色だけで意味を伝えない（`STATE-NOT-COLOR-ONLY`）。

### Notice

- 使う場面: ペインや結果の本文を置き換える実行のエラーと待ちの表示。
- 使わない場面と、代わりに使うもの: 入力欄ごとの誤りは、`TextField` の誤りの文。
  - プレイグラウンドの作業画面で、操作の結果と一時的な注意は `Toast`、続いている状態は `NoticeCountButton` と `NoticePanel` にする。  
    本文の上に後から差し込むと、下のペインを押し下げるため。  
    分け方は「[知らせの出し分け](#知らせの出し分け)」にある。
- 変種: `info`、`success`、`warning`、`danger`。  
  `isAlert` で、出たときに読み上げる。
  - 面の色と線は付けず、印、題、本文をこの順で中央に縦に並べる。  
    そろえは `Notice` が決め、置いた画面の指定に依らない。
    - 例外として、SQL の実行の失敗の知らせ（`ResultView`）は、印と題を中央のままにし、長い本文は左にそろえる。  
      短い本文は題の下の中央寄りに置き、その中で行の始まりをそろえる。
  - 密度の `default` と `compact`（余白 8px、13px）。  
    `compact` はプレイグラウンドの作業画面のコンポーネントだけに使う。
    - apps/playground の ADR: [dense-text-and-targets](../../../apps/playground/adr/dense-text-and-targets.md)
  - 印は密度に依らず 24px にする。
  - 印と題は種類の色（`--app-color-<種類>`）、本文は `--app-color-text` にする。
  - 注意（`warning`）は錆の色にする。  
    DADS は注意を黄か橙にするが、錆は橙に近い色相で、旧サイトの差し色であるため。
- 内容の制約: `title` を必ず渡す。  
  `isAlert` は、送信できなかったときと実行が失敗したときだけに使う。
  - 復帰の操作を 1 つだけ、本文の後に `secondary` の `Button` で置いてよい（例: 未実装の図のエディタで、記事の図の読み込みが通信の失敗で終わったときの「もう一度読み込む」）。  
    主のボタンは置かない。

### Toast

- 使う場面: プレイグラウンドの作業画面で、操作の結果と閉じられる一時的な注意を、下端の要素の上に暗い帯で重ねて出す。  
  例は保存の完了、初期状態に戻したときの「取り消す」、初期状態に戻せなかったとき。
  - packages/ui の ADR: [floating-toast-and-anchored-notice](../adr/floating-toast-and-anchored-notice.md)
- 使わない場面と、代わりに使うもの: 解消するまで続く状態は `NoticeCountButton` と `NoticePanel`。  
  ペインや結果の本文を置き換える知らせは `Notice`。
- 変種: `danger`（失敗）、`warning`（注意）、`info`（お知らせ）、`success`（完了）。  
  種類は色だけで伝えず、異なる形の印（丸とバツ、三角と感嘆符、丸と i、チェックマーク）と読み上げる種類の文字でも区別する（`STATE-NOT-COLOR-ONLY`）。
- 状態: 出ている、ボタンのフォーカス。  
  完了は 4 秒、「取り消す」の付いたものは 5 秒で消える。  
  失敗、注意、お知らせは閉じるまで残す。
  - 明るい表示でも、暗い面（`--app-color-toast-surface`）に白い文字（`--app-color-toast-text`）を置き、ぼかした影と内側の 1px の輪郭（`--app-shadow-toast`）で示す。  
    角丸はタイトルだけなら `--app-radius-toast`（24px）、本文があれば `--app-radius-toast-body`（18px）にする。
  - 高さは 48px 以上にし、Toast の中のボタン（「取り消す」、復帰の操作、閉じるボタン）は 44×44px 以上にする（`TARGET-SIZE`）。  
    「取り消す」と復帰の操作の文字、およびフォーカスの輪には `--app-color-toast-action` を使う（`data-focus-ring="toast"`）。
  - ハイコントラストでは影が消えるため、`CanvasText` の 1px の枠で境界を示す。
- 内容の制約: `title` を必ず渡す。  
  本文（`message`）は 1〜2 文にする。  
  置ける操作のボタンは、閉じるボタンのほかは「取り消す」か失敗の Toast の復帰の操作のどちらか 1 つだけにする。  
  復帰の操作を押しても Toast は閉じず、呼ぶ側が成功のときに消す。  
  ほかの復帰操作は `NoticePanel` に置く。
  - 文字は `--app-text-notice-size`（14px）、行高は `--app-text-notice-line-height`（1.55）にし、タイトルを太字にする。
  - `Toast` だけで出さず、`ToastProvider` の `useToast` で出す。  
    読み上げ、同時 1 件の規則、時間制御、置き場は `ToastProvider` と `ToastViewport` で扱う。
- キーボード: 出てもフォーカスは移らない。  
  F6 キーで Toast へフォーカスを移せる。  
  Tab キーでボタン間を移動し、Enter キーか Space キーで操作する。  
  消えるときに Toast 内にフォーカスがあれば、フォーカスを件数のボタン、デフォルトの戻し先（「…」など）、または元の要素へ移す。

### LiveRegion

- 使う場面: 知らせの文言を、画面に出さずに読み上げる。  
  `ToastProvider` が外に 1 つ置き、`ToastProvider` の中の `Dialog` と `FileDrawer` にも空のまま先に置く。
- 使わない場面と、代わりに使うもの: 画面に出す文に `role="alert"` と `role="status"` を付けない。  
  出したときに読み上げる要素が増えると、同じ知らせを 2 度読むため。
- 変種: 読み上げの緊急度の `alert` と `status`。
- 状態: 空、`alert` で読み上げている、`status` で読み上げている。
  - `alert` と `status` の要素は、画面を開いたときから空のまま置き、文言だけを差し替える。  
    要素を文言と一緒に出すと、読み上げソフトが変化を拾わないことがあるため。
  - 同じ文言を続けて渡しても、文言の要素を入れ直して読み上げる。
  - 同じ描画で届いた文は全て読み上げの領域に入れ、文、緊急度、送り先が同じものは 1 件にする。
  - 同じ緊急度の文が同時に複数あるときは、文ごとに行を分ける。
  - 別の描画で続けて届いた文は、後のものだけを残す。
  - モーダルが開いている間は、開いている中で一番手前のモーダルの `LiveRegion` にだけ新しい文言を流し、外と奥のモーダルは空にする。  
    モーダルの開閉だけでは、前に読んだ文言をもう一度読まない。
- 内容の制約: 文言は、画面の `Toast` の種類・タイトル・本文と同じ文にする。

### ToastProvider

- 使う場面: プレイグラウンドの作業画面の全体を囲む。  
  `Toast` を 1 件だけ持ち、続いている通知、履歴、読み上げの `LiveRegion` を常に置く。  
  `ToastViewport` は 1 つの `ToastProvider` の中に 1 つだけ置く。
  - `Dialog` と `FileDrawer` が開いている間は、一番手前のモーダルの中の `LiveRegion` へ読み上げを移す。  
    `ToastProvider` の外で使う `Dialog` と `FileDrawer` には `LiveRegion` を置かない。
- 使わない場面と、代わりに使うもの: ペインや結果の本文を置き換える知らせは `Notice`。
- 変種: なし。  
  `useToast` は `show`、`dismiss`、`announce`、`setNotice`、`removeNotice` と、面を開閉する `openNoticePanel`、`closeNoticePanel`、`toggleNoticePanel` を返す。  
  `useNoticeCenter` は件数ボタンと面が読む状態と操作を返す。
  - `setNotice` は、`toast: true` で Toast も一緒に出し、さらに `toastAction: true` を渡すと失敗の Toast に通知の操作（`item.action`）を置く。
- 状態: 知らせが無い、Toast を出している、「お知らせ」の面を開いていて Toast を隠している。
  - 時間制御、前の Toast への復帰、通知の置き換え、「取り消す」付きの保護、`ToastViewport` の置き場と幅は「[知らせの出し分け](#知らせの出し分け)」に従う。
  - 履歴: 閉じた失敗・注意・お知らせと、別の失敗・注意・お知らせに置き換わったものは、新しい順に 20 件まで「これまでの通知」に残す。  
    完了と「取り消す」の付いた Toast は残さない。
- 内容の制約: `show` の `urgency` は、失敗を `alert`、それ以外を `status` にする。
  - 次の操作が確定して知らせが要らなくなったら、呼ぶ側が `dismiss` で消す。
- キーボード: F6 キーで表示中の Toast へフォーカスを移せる。  
  Toast にボタンがあれば最初のボタンへ、無ければ Toast 本体へフォーカスを置く。  
  消えるときに Toast 内にフォーカスがあれば、`NoticeCountButton`、`fallbackFocusRef`（例: 「…」）、元の要素の順にフォーカスを戻す。  
  閉じるボタンや復帰の操作のボタンにフォーカスがあるときにそのボタンが無い知らせへ替わったときも、`NoticeCountButton`、`fallbackFocusRef`（「…」など）、元の要素の順にフォーカスを移す。  
  通知の件数が 0 になって `NoticeCountButton` が消えるときは、`fallbackFocusRef`、元の要素の順にフォーカスを戻す。

### NoticeCountButton

- 使う場面: プレイグラウンドの作業画面で、続いている通知（失敗、注意、お知らせ）を件数でまとめて示す。  
  状態の行がある配置では状態の行に置き、状態の行が無い配置では知らせがあるときだけペインの右下に浮かべる。  
  押すと `NoticePanel` を開く。  
  完了は件数に入れない。
  - packages/ui の ADR: [floating-toast-and-anchored-notice](../adr/floating-toast-and-anchored-notice.md)
- 使わない場面と、代わりに使うもの: 押せない状態の印（HTTP の状態コード）は `StatusBadge`。
- 変種: 状態の行に置くデフォルトと、内容の上に浮かべる `isFloating`。  
  `isFloating` を渡したときだけ `--app-shadow-raised` の影が付く。  
  浮かべる位置は使う側が決める。  
  0 件のときは何も描画しない。  
  1 件のときは印と短い名前、2 件以上のときは失敗・注意・お知らせの順に「失敗 2 注意 2 お知らせ 1」のように出す。
- 状態: 閉じている、開いている（`aria-expanded="true"`）、hover とフォーカス。
  - 高さは 24px、角丸は 12px（`--app-radius-pill`）、文字は `--app-text-compact-size`（12px）の太字にする。  
    タッチ端末（`pointer: coarse`）では、押せる領域を見た目の外まで 44×44px 以上に広げる（`TARGET-SIZE`）。
  - 失敗を 1 件でも含むときは枠を `--app-color-danger` にする。  
    ハイコントラストでは開いた状態を選択の色（`--app-forced-on`）で示す。
- 内容の制約: 1 件のときは短い名前と種類の読み上げ文字をそろえ、色だけで種類を伝えない（`STATE-NOT-COLOR-ONLY`）。
- キーボード: Enter キーか Space キーで `NoticePanel` を開閉する。

### NoticePanel

- 使う場面: プレイグラウンドの作業画面で、`NoticeCountButton` またはメニューから開き、「今の状態」と「これまでの通知」をまとめて読む「お知らせ」の面。
  - packages/ui の ADR: [floating-toast-and-anchored-notice](../adr/floating-toast-and-anchored-notice.md)
- 使わない場面と、代わりに使うもの: 一過性の操作の完了や「取り消す」は `Toast`。  
  ペインや結果の本文を置き換える表示は `Notice`。
- 変種: 配置の `anchored`（デフォルト、ボタンの上下に重ねる）と `inline`（通常の流れに置く）。
- 状態: 閉じている、開いている（今の状態が空／1 件以上、これまでの通知が空／1 件以上）。
  - 幅は PC で 400px、スマホで画面の幅から左右 10px ずつを引いた幅にし、高さは 520px までにする。  
    角丸は 18px（`--app-radius-toast-body`）、文字は `--app-text-notice-size`（14px）、行高は `--app-text-notice-panel-line-height`（1.6）にする。
  - タイトルは「お知らせ」とし、中は「今の状態」と「これまでの通知」の 2 つに分ける。  
    今の状態は失敗・注意・お知らせの順に並べ、無いときは「今、知らせることはありません。」と出す。
  - 開いている間は `Toast` を隠して時間計測を止める。
- 内容の制約: 「今の状態」の 1 件につき復帰の操作を 1 つまで置ける（押せる高さ 44px 以上）。  
  「これまでの通知」には操作ボタンを置かない。
- キーボード: 開くと閉じるボタンへフォーカスを移す。  
  Escape キーか閉じるボタンで閉じ、開いた元のボタンへフォーカスを戻す。  
  面の外を押すとフォーカスを移さず閉じる。  
  通知の件数が 0 になって `NoticeCountButton` が消えるときは、`fallbackFocusRef`、元の要素の順にフォーカスを戻す。  
  「お知らせ」の面を開いたまま、中でフォーカスがあるボタンが消えたときは、面の閉じるボタンへフォーカスを移す。

### Switch

- 使う場面: オンとオフを切り替えると、すぐに反映される設定。  
  例は AI からの操作の許可。
- 使わない場面と、代わりに使うもの: 送信ボタンを押すまで確定しない選択は `Checkbox`。
- 変種: なし。
  - DADS にスイッチはないため、`role="switch"` を持つ `button` を、APG の Switch に従って作る。  
    形は iOS の設定、macOS のシステム設定、GitHub の設定のスイッチに合わせる。
  - トラックは 44×24px の長方形、つまみは 20px の正方形にする。  
    角丸は 4px の 1 つだけで、影は付けない。
    - ADR: [radius-shadow-and-stitch](../adr/radius-shadow-and-stitch.md)
- 状態: オフ、オン、hover、フォーカス、無効。
  - オンとオフは、色のほかに、つまみの位置（右がオン）と、オンのときにつまみの中に出すチェックの印で示す（`STATE-NOT-COLOR-ONLY`）。
  - 無効は `aria-disabled` で表し、フォーカスを受けたまま切り替えを止める。
  - つまみは短い遷移で動き、動きを減らす設定では止まる（`MOTION-REDUCE`）。
- 押せる領域: 見出しを含む行全体を押せる領域にし、高さは 44px にする（`TARGET-SIZE`）。  
  トラックそのものの押せる領域も上下に 10px ずつ広げ、44×44px にする。
- 並び: スイッチを左、見出しを右に置く。  
  `Checkbox` と並べたときに、操作の左端をそろえるため。  
  iOS、macOS、GitHub の設定のスイッチは行の右端に置くが、このプロダクトは縦に並べる設定が少ないため、そろえることを選ぶ。
- 内容の制約: `label` を必ず渡す。  
  見出しはオンかオフかによらない名前（「許可する」）にする。
- キーボード: Space キーと Enter キーで切り替える。

### Checkbox

- 使う場面: 選ぶか選ばないかの 2 択のうち、ほかの操作と一緒に確定するもの。  
  例は確認の画面の「このページでは今後尋ねない」。
- 使わない場面と、代わりに使うもの: 切り替えるとすぐに反映される設定は `Switch`。
- 変種: なし。  
  ブラウザの `<input type="checkbox">` を使い、見た目だけを替える。
  - 20px の正方形に、1px の枠（`border-field`）と 4px の角丸を付ける。  
    チェックありは、主の色の面に `text-inverse` のチェックの印を重ねる。
- 状態: チェックなし、チェックあり、hover、フォーカス、無効。  
  チェックありは、色のほかにチェックの印で示す（`STATE-NOT-COLOR-ONLY`）。
  - 無効はブラウザの `disabled` で表し、フォーカスを受けない。
- 押せる領域: 見出しを含む行全体を押せる領域にし、高さは 44px にする（`TARGET-SIZE`）。
- 内容の制約: `label` を必ず渡す。  
  `<label>` で欄に結ぶため、文字を押しても切り替わる。
- キーボード: Space キーで切り替える。

### Disclosure

- 使う場面: リクエストとレスポンスの詳細。
- 使わない場面と、代わりに使うもの: 並んだ内容から 1 つを選んで見せるなら `Tabs`。
- 変種: 最初から開いた `defaultOpen`。
  - 密度の `default` と `compact`（要約 24px）。  
    `compact` はコードを動かす画面のコンポーネントだけに使う。  
    要約は、タッチ端末（`pointer: coarse`）では 44px にする。
    - apps/playground の ADR: [dense-text-and-targets](../../../apps/playground/adr/dense-text-and-targets.md)
- 状態: 閉じている、開いている、hover、フォーカス。  
  JavaScript が無くても開閉できる（`<details>`）。
- 内容の制約: `summary` に、開いて読める内容が分かる文を渡す。
- キーボード: Enter キーと Space キーで開閉する。

### Loading

- 使う場面: 1 つの領域の中の待ち。  
  端末のシェルの起動、プレビューの起動の段階の題と画面が出た後にサーバーが全て終わったときの 1 行、パッケージのインストール、SQL の実行、SQL のパネルだけの画面の PGlite の読み込みと初期データの投入。
- 使わない場面と、代わりに使うもの: ボタンを押した後の待ちは、`Button` の読み込み中の状態。  
  コードを動かせるようになるまでの待ちは、`PageLoading`。
- 変種: 密度の `default` と `compact`（13px）。  
  `compact` はプレイグラウンドの作業画面のコンポーネントだけに使う。
  - apps/playground の ADR: [dense-text-and-targets](../../../apps/playground/adr/dense-text-and-targets.md)
  - 読み上げの有無の `isAnnounced`（デフォルトは `true`）。  
    `false` にすると読み上げない。  
    同じ文を別の `LiveRegion` で読む画面で使う。
- 状態: 読み込み中だけ。  
  薄い罫の上を主の色の罫が左から伸びて右へ抜ける。  
  DADS のプログレスインジケーターは円を使うが、版面と同じ罫で組めるため。
- 内容の制約
  - `label` を必ず渡し、何を待っているかを画面に出す。
  - 続けて起きる 2 つの待ち（PGlite の読み込みから初期データの投入へ）では、文を替えない。  
    文が替わると、スクリーンリーダーが 2 回読み上げるため。

### PageLoading

- 使う場面: コードを動かす画面で、コードを動かせるようになるまでの待ち。  
  プロジェクトの読み込みと、Node の実行環境の起動。
- 使わない場面と、代わりに使うもの: 1 つの領域の中の待ちは、`Loading`。  
  ボタンを押した後の待ちは、`Button` の読み込み中の状態。
  - SQL のパネルだけの画面の PGlite の読み込みと初期データの投入は、SQL のパネルの結果の欄の `Loading` で出す。  
    読み込む間も、実行のボタンは押せる。
  - 記事の画面には使わない。  
    文が 13px で、コードを動かす画面にだけ許す大きさであるため。
    - apps/playground の ADR: [dense-text-and-targets](../../../apps/playground/adr/dense-text-and-targets.md)
- 状態: 読み込み中だけ。  
  画面全体をペインの面（`surface-pane`）で覆い、中央に 13px の文と、その下の主の色の筆の線を置く。  
  筆の線は左から伸びて右へ抜ける（1 周 1600ms）。  
  動きを減らす設定では、全長の筆の線を動かさずに出す。
  - 待ちの間は、まだ操作できない画面を見せない。  
    画面の隅に小さな印だけを出すと、狭い配置で下のタブの帯に重なり、まだ操作できない画面を操作できるように見えるため。
  - メニュー（`--app-layer-menu`）と候補の一覧（`--app-layer-suggestions`）より上の `--app-layer-page-loading` に重ねる。  
    覆いはぼかさず、ペインの面で塗りつぶす。
  - 覆っている間は、覆いの外の要素を `inert` にし、フォーカスを覆いの外に出さない。  
    覆いが消えたら `inert` を外し、覆う前にフォーカスがあった要素へフォーカスを戻す。
  - ハイコントラストでは、覆いは `Canvas` の色になる。  
    筆の線は選択の色（`--app-forced-on`）で塗る。  
    `mask` は外さず、筆の線の形のまま出す。  
    全幅の帯にするのは、`Tabs` の選んだタブの下の帯だけにする。
    - ADR: [solid-tab-indicator-in-forced-colors](../adr/solid-tab-indicator-in-forced-colors.md)
- 内容の制約
  - `label` を必ず渡し、何を待っているかを画面に出す。
  - 画面に出すのは 1 つだけにする。
  - 続けて起きる 2 つの待ち（プロジェクトの読み込みから起動へ）では、文を替えない。  
    文が替わると、スクリーンリーダーが 2 回読み上げるため。
  - 画面の全ての領域が同じ処理を待つ間は、各領域の `state` を `pending` にする。  
    `pending` の領域は、読み上げ用のタイトルだけを残し、操作、中身の上の帯（ファイルのタブ、URL の欄）、中身を出さない。  
    領域ごとに `Loading` を並べない。

### PlaceholderLines

- 使う場面: 中身が届くまでの白い所。  
  コードを動かす画面のファイルの一覧（6 本）とエディタ（8 本）。
- 使わない場面と、代わりに使うもの: 待ちの文を出す所は `Loading`。
- 状態: 1 つ。  
  線は動かさない。  
  ハイコントラスト（`forced-colors: active`）では `CanvasText` の 1px の枠で描く。
- 内容の制約: `count` で線の本数を渡す。  
  飾りなので読み上げない（`aria-hidden="true"`）。

### Breadcrumb

- 使う場面: シリーズ詳細の位置。
- 使わない場面と、代わりに使うもの: シリーズの前と次の記事へ移るなら `SeriesPager`。
- 状態: リンクの hover とフォーカス。  
  最後の項目は今のページで、リンクにしない。
  - hover で、リンクのボックスの下に筆の線を左から 1 回引く（ボックスの `::after` の `clip-path`）。  
    線はボックスに付けるため、ラベルが折り返しても 1 本で崩れない。
- 内容の制約: 最後の項目に、今のページのタイトルを渡す。
- キーボード: リンクの標準の操作だけを持つ。

### TreeView

- 使う場面: `FileTree` と `ConsoleEntryList` が組むツリー表示。
- 使わない場面と、代わりに使うもの: ファイルの作成、名前の変更、移動、削除まで扱うなら `FileTree`。  
  入れ子の無い一覧には使わない。
- 変種: 項目の高さの `default`（44px）と `compact`（24px）。
  - `compact` はコードを動かす画面のコンポーネントだけに使う。
  - 押せる領域を 44×44 CSS px 以上にする原則（`TARGET-SIZE`）の例外にする。  
    WCAG 2.2 の AA（2.5.8）の 24×24 CSS px 以上にする。
  - タッチ端末（`pointer: coarse`）では、行の高さを 44px にする。  
    24px の行に 44px の押せる領域を重ねると、隣の行の押せる領域と重なるため。
  - `compact` の文字は、`textSize` で 12px（コンソールの値のツリー、高さ 24px）か 13px（`body-compact`）にする。
  - `appearance="outline"` は、16px の字下げ、縦の罫線、選んだ項目を灰色の面、`currentId` で渡した開いている項目を `primary-surface` の面と左の 2px の `primary` の罫で示す。  
    `body-compact` と `appearance="outline"` を組み合わせたときは、マウスで操作する端末（`pointer: fine`）で行の高さを 26px にする。
  - 項目の `mark` は名前の後ろに出す印、`closedMark` は枝を閉じている間だけ `mark` の後ろに出す印として描く。
  - `compact` の行の hover の面は `var(--app-pane-hover-bg, var(--app-color-surface-pane-subtle))` で塗る。  
    `--app-pane-hover-bg` に `surface-ground` を渡した面の中では、`surface-ground` になる。
  - 13px では、選んだ項目を太字にせず、面の色と左の 2px の `primary` の罫で示す（`appearance="outline"` では開いている項目をこの見た目にする）。
  - 長い名前は折り返し、アイコンと名前の間は `--app-space-xs` にする。  
    `FileDrawer` のように狭い面に置く側からは、`--app-tree-gap`、`--app-tree-name-overflow`、`--app-tree-name-space` で変えられる。
  - apps/playground の ADR: [dense-text-and-targets](../../../apps/playground/adr/dense-text-and-targets.md)
- 状態: 枝の開閉、選択、hover、フォーカス、名前の欄を開いている。
  - `editor` を渡すと、項目の名前の代わり（`rename`）か、枝の子の先頭に足した行（`insert`）に、名前の欄を描く。
  - 項目の中に押せる要素を入れない規則の例外にする。  
    名前を打つ欄を、その名前がツリーに出る位置に置くため。
  - 欄の中のキーとクリックは、ツリーの操作（タイプアヘッド、Delete、Enter、枝の開閉）に使わない。
  - `TreeView` は、欄のある行までの閉じた枝を開く。
  - `TreeView` は、欄のある行にフォーカスの輪を引かない。  
    `editor` に渡す欄が自分のフォーカスの表示を持つ。  
    行の輪と欄の枠が接して、二重の枠に見えるため。
    - ADR: [inset-focus-ring](../adr/inset-focus-ring.md)
  - 欄を閉じた後、フォーカスがどこにも無ければ、`TreeView` はフォーカスをツリーの項目へ戻す。
  - 戻す先は、欄を閉じるまでに `selectedId` が変わり、その項目が見えていれば、その項目にする。  
    それ以外のときは、欄を開く前にフォーカスがあった項目にする。
  - `focusAfterEdit` に項目の id を渡すと、`TreeView` は戻した後にその項目が見えるようになったら、フォーカスをその項目へ移す。  
    呼ぶ側が保存を待ってから、作った項目や名前を変えた項目をツリーに足すため。
  - 移す前に、利用者がツリーを操作するか、フォーカスがほかの要素へ移ったら、移さない。  
    その項目がツリーに出ないとき（保存の失敗）は、戻した項目にフォーカスを置いたままにする。
  - `revealId` に項目の id を渡すと、`TreeView` はその項目の祖先の枝を開き、その項目がツリーに出たらフォーカスを移す。  
    欄を使わない操作（項目を移す操作）の後に、移した項目へ移るため。  
    同じ値では 1 度だけ移す。  
    移した後に `onRevealed` を呼ぶため、呼ぶ側は `revealId` を `undefined` に戻す。
- ドラッグ＆ドロップ: `onDropItem` を渡すと、マウスで項目をドラッグし、枝の行かツリーの空いた場所（ルート）へドロップできる。
  - 葉の行へドロップしたときは、その葉の親の枝をドロップ先にする。
  - ドラッグの間は、ドロップ先の枝の行を `primary-surface` で塗る。  
    ルートへドロップするときは塗る行が無いため、ツリー全体に内側の輪（`.treeDropRoot` の `outline-offset: -2px`）を引く。
  - 閉じた枝の上で 500ms 止まると、その枝を開く。  
    ドラッグをやめずに深い枝へドロップするため。
  - ドロップ先が項目のいまの親でも、`onDropItem` を呼ぶ。  
    断るかは呼ぶ側が決める。
  - ツリーの外からのドラッグ（OS のファイル）は受けない。
  - `canDropOn` が `false` を返す枝の上では、行を塗らず、開かず、ドロップしても `onDropItem` を呼ばない。
  - ドラッグ＆ドロップにはキーボード操作が無い。  
    呼ぶ側は、同じ操作をメニューで用意する。
- 内容の制約: `label` をツリーの名前に渡す。
  - 項目の `label` は、タイプアヘッドが探す文字列。  
    文字列の一部を太字にするために `content` を渡すときも、`label` と同じ文字列を描き、押せる要素を入れない。
  - `TreeView` は見えている項目の `children` だけを読み、開いていない枝の下の項目の `children` は読まない。  
    そのため、`children` は初めて読まれたときに子を作る getter にしてよい。
  - `editor` を渡したときだけ、欄を置く項目を探すためにツリー全体の `children` を読む。
- キーボード: APG の Tree View に従う。  
  上下の矢印キーで項目を移り、右の矢印キーで枝を開いて子へ、左の矢印キーで枝を閉じて親へ移る。  
  Home キーと End キーで端の項目へ移り、Enter キーで選ぶ。
  - `onSelect` を渡さないツリーでは、Enter キーと Space キーで枝を開閉する。
  - `isTabStop` を `false` にすると、ツリーの項目を Tab キーの順に入れない。  
    ツリーを、キーボードで移る一覧の行の中に置くときに使う。
    - 呼ぶ側は、`role="tree"` の要素の中の `role="treeitem"` の要素を探して `focus()` を呼ぶ。  
      項目は見えている順に平らに DOM に並ぶ。
  - `onEdge` を渡すと、ツリーの端のキー（最初の項目での上の矢印、最後の項目での下の矢印、開いていないルートの項目での左の矢印）で呼ぶ。  
    呼ぶときはキーを押したツリーの項目にフォーカスがあるため、呼ぶ側はフォーカスのある要素から端に着いたツリーを探してよい。  
    呼ぶ側はフォーカスをツリーの外へ移す。
  - APG が必須としない操作として、次を追加する。
    - 文字を打つと、その文字で始まる項目へ移る（タイプアヘッド）。  
      長いツリーで目的の項目へ早く移るため。
    - `onRequestRename` を渡すと、項目で F2 キーを押して名前の変更を呼べる。  
      項目は `aria-keyshortcuts="F2"` を持つ。
    - `onRequestDelete` を渡すと、項目で Delete キーを押して削除の確認を呼べる。  
      項目は `aria-keyshortcuts="Delete"` を持つ。  
      両方を渡すと、`aria-keyshortcuts` は `"F2 Delete"` になる。

### SplitPane

- 使う場面: エディタ、端末、プレビューの間の境界。
- 使わない場面と、代わりに使うもの: 大きさを利用者が変えない並びには使わない。
- 変種: 左右に分ける `horizontal` と、上下に分ける `vertical`。
  - 仕切りの値の単位を `unit` で選ぶ。  
    `percent` は左か上の領域の割合（20〜80%、5% ずつ）、`px` は左か上の領域の幅か高さ（160〜480px、16px ずつ、デフォルト 220px）。  
    画面の左に並べるファイル一覧は、`px` で初期の幅を単独のページでは 240px、記事の埋め込みでは 200px にする。
  - `isPrimaryHidden` に `true` を渡すと、左か上の領域と仕切りを隠しつつ要素を残し、中身の状態と大きさを保つ。  
    `primaryId` は、領域を開閉するボタンが `aria-controls` で指すときに渡す。
  - `isSecondaryCollapsed` に `true` を渡すと、下の領域の高さを中身に合わせ、上の領域が残りを使い、仕切りを出さない。  
    仕切りの値は残り、どちらの領域の要素も作り直さない。  
    上下に並べるときに使う。
  - 仕切りの見た目を `boundary` で選ぶ。  
    省略時は `line` で、面の色を変えずに 1px の罫を引く。  
    `surface` は、右か下の領域（`secondary`）を `--app-color-surface-pane` の面にし、境の罫を `--app-color-border-field` の 1px にする。  
    マウスを載せたときは 2px になる。
    - タッチ端末（`pointer: coarse`）では、44px の仕切りを `--app-color-surface-pane-subtle` の帯にし、両端に `--app-color-border-field` の 1px の枠を引く。  
      中央には 32×4px（`horizontal` では 4×32px）のつまみを出す。
    - マウスで操作する端末では帯を出さない。  
      仕切りが場所を取らず、帯を塗ると両側の行の文字に重なるため。
- 状態: デフォルト、フォーカス、引いている間。
- 内容の制約: `label` を仕切りの名前に渡す。
- 押せる領域: 仕切りは場所を取らず、押せる幅 8px を両側のペインに 4px ずつ重ねて置く。  
  ペインの間は空けず、境に 1px の罫を引く。
  - apps/playground の ADR: [dense-text-and-targets](../../../apps/playground/adr/dense-text-and-targets.md)
  - apps/playground の ADR: [flush-panes](../../../apps/playground/adr/flush-panes.md)
  - 8px は `TARGET-SIZE` の例外。  
    マウスで押す配置だけで使い、キーボードの矢印キーで同じ操作ができる。
  - タッチ端末（`pointer: coarse`）では、押せる幅を 44px にし、ペインに重ねずにペインの間に 44px の場所を取る。  
    ペインの縁の操作（ファイル一覧のメニュー、タブの閉じるボタン）を、指で押せるまま残すため。
    - apps/playground の ADR: [dense-text-and-targets](../../../apps/playground/adr/dense-text-and-targets.md)
  - 境の 1px の罫はいつも出し、`line` では `border`、`surface` では `border-field` で引く。  
    どちらも、マウスを載せたときに `border-field` の 2px の線にする。
  - フォーカスの輪は仕切りの内側に引く（`data-focus-ring="inset"`）。  
    8px の外に輪を引くと、両側のペインの面に重なるため。
- キーボード: APG の Window Splitter に従う。  
  左右（`vertical` では上下）の矢印キーで仕切りを動かし、Home キーと End キーで端まで動かす。

### FileIcon

- 使う場面: ファイルツリーの印。  
  エディタのタブには出さない。
- 使わない場面と、代わりに使うもの: 意味を伝える印には使わない。  
  印は読み上げから外すため、意味は文で伝える。
- 変種: ファイルとディレクトリ。  
  ディレクトリは開閉で形が変わる。
  - ファイルは、拡張子を表す 1〜2 字の印を等幅の太字で描く。  
    印の文字と色は、画面仕様書の `.fig` に合わせる。
    - `ts` と `tsx` は `TS`、`js` と `jsx` と `mjs` と `cjs` は `JS` で、`code-function` の色にする。
    - `html` は `<>` で `code-keyword`、`css` は `#` で `code-type`、`go` は `GO` で `code-type` の色にする。
    - `json` は `{}`、`sql` は `DB` で、`code-number` の色にする。
    - `mod` は `M`、`md` は `MD` で、`code-comment` の色にする。  
      ほかの拡張子は、拡張子の先頭の 2 字を大文字にし、`code-comment` の色にする。
- 内容の制約: ファイルの名前を `name` に渡す。

### ArtBand

- 使う場面: カタログで版画風の図柄を見せるときだけ。  
  サイトのページには置かない。  
  トップの挿絵は水墨の門の絵と立体の庭で、`ArtBand` を使わない。
  - apps/web の ADR: [ink-background-as-css-mask](../../../apps/web/adr/ink-background-as-css-mask.md)
  - apps/web の ADR: [sumi-gate-and-garden](../../../apps/web/adr/sumi-gate-and-garden.md)
- 使わない場面と、代わりに使うもの: 記事の本文、コードを動かす画面、フッターには置かない。
  - apps/web の ADR: [sumi-gate-and-garden](../../../apps/web/adr/sumi-gate-and-garden.md)
- 変種: 図柄の `kasumi`、`seigaiha`、`moonPine` と、置き方の `band`、`fill`。  
  図柄ごとの特徴は [挿絵の Design Doc](../src/art/DesignDoc.md) にある。
- 状態: なし。  
  読み込んだ直後に 1 回だけ動く。
- 内容の制約: 挿絵は読み上げから外す。  
  挿絵に意味を持たせない。

### ThemedImage

- 使う場面: 明暗で絵そのものが違う 2 枚の画像のうち、片方を表示するとき。
- 使わない場面と、代わりに使うもの: 色を文字に合わせるだけの SVG には使わない。  
  明暗で絵が変わらない 1 枚の画像は、通常の `<img>` で置く。
- 状態: ライトの画像を表示している、ダークの画像を表示している。  
  隠した側は読み上げず、JavaScript が有効なときは読み込まない。
  - 指定が無ければ、`html` の `data-theme` と OS の設定で表示する側が決まる。
  - テーマと別の条件で選ぶ画面では、祖先の要素に `--themed-image-light` と `--themed-image-dark` を組で指定する。  
    値は `block` か `none` にし、指定はテーマより優先する。
- 内容の制約: `light` と `dark` のそれぞれに、画像のパス、代替テキスト、幅、高さを渡す。  
  大きさと枠は持たないため、置く側が親から `img` に指定し、`display` は指定しない。

### SearchBox

- 使う場面: 記事の検索語の入力と候補。  
  サイトにはまだ検索の画面が無い。
- 使わない場面と、代わりに使うもの: 検索でない入力は `TextField`。
- 変種: なし。  
  欄は `TextField` の `underline` で、送信ボタンを置かず、Enter キーで送信する。  
  欄が 1 つの form のため、JavaScript が無くても送信できる。
  - 見出しは読み上げにだけ渡し、画面には虫眼鏡の印と明朝の案内の文を出して欄の役割を示す。  
    和の感じはボタンではなく欄の罫と書体で出す。
- 状態: 空、候補あり、候補を選んでいる、候補なし。  
  候補が無いときは、その文を読み上げる。
- 内容の制約: `label` を必ず渡す。  
  候補が無いときの文は `emptyMessage` で渡す。
- キーボード: APG の Combobox に従う。  
  上下の矢印キーで候補を移り、端から反対の端へ回る。  
  候補を選んでいるときの Enter キーはその候補へ移り、それ以外の Enter キーは検索を送信する。  
  Esc キーで候補を閉じる。  
  変換中の入力のキーは扱わない。

### TableOfContents

- 使う場面: 記事の見出しの一覧と、読んでいる見出しの表示。  
  今は使う画面が無い。
- 使わない場面と、代わりに使うもの: シリーズ詳細の位置は `Breadcrumb`。
- 変種: 見出しの段の `2` と `3`。  
  `3` の見出しは、直前の `2` の見出しの下に入る。
- 状態: リンクの hover とフォーカス、読んでいる見出し。  
  読んでいる見出しは錆（`current-page`）の色と太字と左の罫で示し、JavaScript が動くときだけ出す。
  - hover で、見出しの文字のすぐ下に 2px の罫を左から 1 回引く（背景の罫の `background-size` の切り替え）。  
    長い見出しは折り返すため、筆の線ではなく罫にする。
  - 罫は行高 130% で折り返しても、次の行の文字に接しない。
- 内容の制約: 見出しを記事の順に渡す。
- キーボード: リンクの標準の操作だけを持つ。

### SeriesPager

- 使う場面: シリーズの中の位置と、シリーズのページおよび前と次の記事へのリンク。
- 使わない場面と、代わりに使うもの: シリーズでない記事どうしのリンクは、本文の Markdown のリンク。
- 変種: `seriesHref` を渡すと、見える位置表示の中のシリーズの名前を本文中の `Link` にする。  
  渡さないと文字だけで出す。  
  前か次の記事が無い側は描かない。
- 状態: リンクの hover とフォーカス。
  - hover で面の色を替え、記事のタイトルのすぐ下に 2px の罫を左から 1 回引く（背景の罫の `background-size` の切り替え）。  
    タイトルは折り返すため、筆の線ではなく罫にする。
  - 罫は行高 130% で折り返しても、次の行の文字に接しない。
  - タイトルには下線を引くため、罫は下線に重なり、hover で下線が太くなる形に見える。
- 内容の制約: シリーズの名前、何本目か、全体の本数を渡す。  
  シリーズのページへのリンクを出すときは、使う側が `seriesHref` に URL を渡す。
- キーボード: リンクの標準の操作だけを持つ。

### FileTree

- 使う場面: コードを動かす画面のファイルとディレクトリの一覧、作成、名前の変更、移動、削除。  
  `TreeView`、`ActionMenu`、`Dialog` を組む。
- 使わない場面と、代わりに使うもの: 一覧を見せるだけなら、操作の props を渡さずに読むだけのツリーにする。
- 変種: 渡す操作（作成、ディレクトリの作成、名前の変更、移動、削除）ごとに、一覧の上の操作の行とメニューの項目が出る。
  - `sidebar` を渡すと、面を `surface-pane-side` で塗り、行の hover の面を `surface-ground` にする。  
    PC の配置で、画面の左にエディタと並べるときに使う。
  - `currentId` で開いているファイルを渡し、`primary-surface` の面と `aria-current` で示し、選んだ項目の灰色の面と分ける。
  - `fileStates` で項目ごとの印を渡し、未保存の点、`+`（新規）、`~`（変更）、閉じたディレクトリの `•`（中に変更あり）を行の右端に表示する。
  - `mutedIds` を渡すと、その id の項目の名前だけを `text-secondary` で描く。
    - 選んだ状態と開いている状態でも薄いままにする。
    - アイコン、印、ディレクトリの中の項目の色は変えない。
- 状態: 選んだ項目あり、選んだ項目なし、作成中と名前の変更中の欄、名前の誤り、メニューを開いている、移す先を選んでいる、移す先の誤り、薄い項目がある、空、起動を待つ空（`pending`）、読み込み中、エラー。  
  削除は `ActionMenu` の `isDanger` の項目にする。
  - 起動を待つ空（`pending`）に `content` を渡すと、空の面に中身を出す。
  - 作成と名前の変更は、ツリーの行の中の欄で行う。  
    ペインの上に欄を出すと、どの場所に項目ができるかが欄から分からないため。
  - 作成の欄の行は、選んだディレクトリ（ファイルを選んでいるときは、そのファイルのディレクトリ）の子の先頭に足す。  
    そのディレクトリまでの枝を開き、行の字下げとアイコンをほかの行とそろえる。
  - 名前の変更の欄は、その行の名前の代わりに出す。  
    ファイルは拡張子の前までを選んで始め、ディレクトリと `.` で始まる名前は全体を選ぶ。
  - 欄の行は 26px（タッチ端末では 44px）の高さで、欄の枠は `border-field`、誤りのときは `danger` の 1px の罫にする。
    - 欄にフォーカスがある間は、輪が `danger` の罫に重なる。  
      そのため、`danger` の罫はほかのウィンドウへ移って欄からフォーカスが外れたときだけ見える。
    - `TextField` の面と下罫でなく、4 辺の枠にする。  
      26px の行の中で、薄い面と下罫だけでは欄の範囲が分かりにくいため。
  - 欄にフォーカスがある間は、欄の枠に重ねて内側の輪（`data-focus-ring="inset"`）を引く。  
    欄の行には輪を引かない。
    - 誤りのときも、輪は墨のままにする（`FOCUS-ONE`）。  
      誤りは、欄の下の印と理由と `aria-invalid` で示す。
    - ADR: [inset-focus-ring](../adr/inset-focus-ring.md)
  - 欄の中の名前は、欄を開いていない行の名前とほぼ同じ位置に描く。  
    名前の変更を始めたときに、名前が横へ動かないため。
  - 誤りの理由は、`TextField` と同じ誤りのアイコンを付けて欄の下に出し、下の行を押し下げる。  
    下の行に重ねて出すと、詰めたペインで下の行の名前を隠すため。
  - 欄は `TextField` を使わず、`FileTree` で扱う。  
    `TextField` は `compact` でも 28px の高さがあり、26px の行に収まらないため。
- 移す操作: `onMove` を渡すと、メニューに「移動」を足し、ツリーの項目をドラッグ＆ドロップでも移せる。
  - 「移動」は、タイトルが「<名前> を移す」のダイアログを開く。  
    ディレクトリだけのツリーの先頭に「プロジェクトのルート」の行を置き、初めは項目のいまの親を選ぶ。  
    ルートの行は閉じないよう、ディレクトリの 1 段目と同じ段に置く。  
    ボタンは「やめる」と「移動する」。
  - ドラッグ＆ドロップでは、ファイルの行の上にドロップすると、そのファイルのディレクトリへ移す。  
    ドロップ先の表示は `TreeView` の規則に従う。
  - 次の先へは、`onMove` を呼ばずに理由を出す。  
    ダイアログではツリーの下に出してダイアログを開いたままにし、ドラッグ＆ドロップでは一覧の下に `role="alert"` で出す。
    - 移す先に同じ名前の項目がある。  
      理由の文は、移す先のパスを示し、別の名前を求める。
    - ディレクトリを自分の下へ移す。  
      自分の行へドロップしたときは、少し動かしただけの誤ったドラッグとみなし、何もしない。
  - いまの親へ移すときは、`onMove` を呼ばず、何もしない。
  - `canMoveInto` が `false` を返すディレクトリとその下は、移す先にしない。  
    ダイアログのツリーに出さず、ドラッグ＆ドロップではドロップ先にしない。  
    呼ぶ側が中身を一覧に出さないディレクトリ（`node_modules`）に使う。
  - `onMove` も `FileTreeResult` を返す。  
    断られたときは、上と同じ場所に `error` の文を出す。  
    受け入れたときは、返した `id` の項目がツリーに出たら、移す先を開いてフォーカスを移す（`TreeView` の `revealId`）。
- 内容の制約: Enter キーを押したとき、次の名前は確定しない。  
  欄を開いたまま、欄の下に理由を出す。  
  理由は `aria-describedby` で欄に結ぶ。
  - 空の名前と空白だけの名前
  - 同じディレクトリにある項目と同じ名前
  - `/` を含む名前と、`.` と `..` だけの名前
  - 呼ぶ側が断った名前。  
    `onCreate`、`onCreateDirectory`、`onRename` は、受け入れたときは新しい項目の id を `{ id }` で、断るときは理由の文を `{ error }` で返す（`FileTreeResult`）。  
    `FileTree` は、`error` の文を欄の下に出す。
    - 呼ぶ側の規則（Go のツールの `\` を含む名前など）で断った理由も、`FileTree` の規則で断った理由と同じ場所に出すため。
    - 保存を待つ呼ぶ側も、`id` は先に返す。  
      保存の失敗は呼ぶ側が出す。
    - 呼ぶ側が非同期に決めるときは、`{ id }` か `{ error }` を Promise で返してよい（`FileTreeOutcome`）。  
      `FileTree` は、決まるまで欄を開いたままにし、確定と取り消しと、別の欄を開く操作を受けない。  
      待つ間にフォーカスが外れたときは、断られたら取り消す。  
      Promise が失敗したときは、確認できなかった理由を欄の下に出す。
- キーボード: `TreeView` の操作を継ぐ。  
  F2 キーで名前の欄を開き、Enter キーで確定し、Esc キーで取り消す。  
  Delete キーで、選んだ項目の削除（`onDelete`）を呼ぶ。  
  確認のダイアログは呼ぶ側が `ConfirmDialog` で開く。
  - ドラッグ＆ドロップの代わりに、メニューの「移動」のダイアログで移す。
  - 欄からフォーカスが外れたときは、誤りの無い名前なら確定し、空か誤りがあるか、呼ぶ側が断ったときは取り消す。  
    名前を変えずに確定したときは、取り消したときと同じにする。
  - ほかのウィンドウへ移ってフォーカスが外れたときは、確定も取り消しもしない。  
    戻ると欄にフォーカスが戻る。
  - IME の変換を確定する Enter キーでは、名前を確定しない。
  - Enter キーと Esc キーで欄を閉じた後は、フォーカスをツリーの項目へ戻す。  
    確定で選んだ項目が変わったとき（作った項目、パスの変わった項目）はその項目へ、それ以外のときは欄を開く前にフォーカスがあった項目へ戻す。
  - 確定の後は、呼ぶ側が返した `id` を `TreeView` の `focusAfterEdit` に渡す。  
    その項目が後からツリーに出たら、フォーカスをその項目へ移す。
    - ファイルが無いツリーでも、返した項目がツリーに出るまでは、空の文を出さずにツリーを描いたままにする。  
      ツリーを外すと、項目が出たときに移す先が無くなるため。
  - ファイルが無いツリーで、作成の欄を Esc キーで取り消したときは、作成を始めたボタン（「新しいファイル」か「新しいディレクトリ」）へフォーカスを戻す。  
    ツリーが外れて、戻す項目が無いため。

### PaneTabs

- 使う場面: コードを動かす画面の狭い配置で、エディタ、端末、プレビューのようなペインを 1 つずつ切り替えて出す。  
  未実装のスライドのエディタの狭い配置で、「エディタ」と「プレビュー」を切り替える場面にも使う。
  - apps/playground の ADR: [narrow-layout](../../../apps/playground/adr/narrow-layout.md)
- 使わない場面と、代わりに使うもの: エディタのファイルの切り替えは `Tabs`。  
  ペインを並べられる幅では `SplitPane`。
- 変種: タブの並びの置き場の `bottom`（縦の画面の下の帯）、`start`（高さ 500px 未満の左の縦の帯）、`top`（記事の埋め込み枠の上の帯）、`none`（帯を描かず、呼ぶ側がペインを切り替える）。
  - `bottom` と `start` は、20px の印の下に 12px のラベルを置く。  
    `top` は、印の右に 13px の太字のラベルを置く。  
    記事のバーとタブで共有する 20×20 の印の path は `@fukuemon/ui/pane-icons` にある。
  - ラベルは折り返さない。
  - `bottom` の帯は、画面の縁から離した浮いた丸い帯（`surface-glass-solid` の面と影、角丸 `--app-radius-pill`）にする。  
    `bottom` の帯は面の下端に重ね、覆う高さを `--app-pane-tabs-bar-room` でペインに渡す。  
    幅 374px 以下では帯と項目の余白を詰める。
  - `bottom` のタブは、幅をラベルの長さ以上にする。  
    並べた幅が帯を超えるときは、帯を横スクロールさせる。
  - `bottom` の帯は、右に隠れたタブがある間、右端を `surface-glass-solid` の色で薄くする（`PaneTabs.module.css` の `.scroller::after`）。  
    色は `--app-scroll-fade-bg` の `surface-glass-solid`（`bottom` 以外の置き場では `surface-pane`）で、幅は 24px。
  - `bottom` のラベルは隣のラベルと重ならない。
  - 選んだタブが帯の外にあっても、帯は自動ではスクロールしない。
  - 帯の先頭に、タブの並びの外の操作を 1 つ置ける（`leading`）。  
    ファイルのドロワーを開くボタンに使う。  
    タブの並び（`role="tablist"`）の中に、タブ以外の操作を置けないため。
  - 選んでいるペインの下に帯を置ける（`footer`）。
    - 置き場が `bottom` のときは高さを持つ `footer` を帯の上に置き、ペインを切り替えても作り直さない。  
      自分で帯を避ける `footer` には `data-bar-overlay` を付ける。
- 状態: デフォルト、hover、フォーカス、選択。  
  `top` と `start` の選んだタブには帯のペインの側の端に緑の筆の線を引き、`bottom` の選んだタブは `primary-surface` の丸い面で示す。  
  選んだタブはラベルを太字にする。
  - 選んでいないペインも描いたまま、`hidden` で隠す。  
    タブを替えても、端末の出力とエディタの入力を残すため。
  - `placement` が `none` のときは、パネルを `role="region"` にして、囲む要素に `data-focus-ring="frame"` を付ける。  
    パネルにフォーカスしたときの輪は、枠の内側の 4 辺に出る。
  - 帯のあるパネルは、ふだんは `tabindex` を持たず、押してもフォーカスを受けない。  
    呼ぶ側が `tabindex="-1"` を付けてフォーカスを移すと、フォーカスがある間は帯の有無が替わっても `tabindex` を保ち、囲む要素に `data-focus-ring="frame"` が付いて枠の内側の 4 辺に輪が出る。
- 内容の制約: `label` をタブの並びの名前に渡す。  
  どのタブにも印とラベルを渡す。
  - タブと先頭の操作は、どの置き場でも 44×44 px 以上を押せる（`TARGET-SIZE`）。
- キーボード: `bottom` と `top` は左右の矢印キー、`start` は上下の矢印キーで隣のタブへ移って選び、端から反対の端へ回る。  
  Home キーと End キーで端のタブへ移る。

### FileDrawer

- 使う場面: コードを動かす画面の狭い配置で、ファイルツリーを画面の左から重ねて出す。
- 使わない場面と、代わりに使うもの: 確認は `Dialog`。  
  ペインを並べられる幅では、ファイルツリーを左の段に常に出す。
- 状態: 開いている、閉じている。  
  閉じると、開く前にフォーカスがあった要素へフォーカスを戻す。
  - 幅は画面の 5/6 で、20rem を超えない。  
    残りの画面は、薄い墨の面（`overlay`）で覆う。
  - 面の高さは `100dvh` から `--app-drawer-covered` を引いた値にし、上端は `--app-drawer-top` だけ下げる。  
    値は呼ぶ側が渡す。
  - 面の高さが変わると、フォーカスのある名前の欄の行を見える位置へ送る。  
    名前の誤りの文が出て欄の行の高さが変わったときも、欄の行を見える位置へ送る。  
    欄の行が一覧の見える範囲より高いときは、行を送った後に誤りの文も見える位置へ送る。
  - `surface-raised` の面と、右の縁の 1px の枠で示し、影を付けない。  
    幅 48rem 以上では角を丸めず、幅 48rem 未満では右の 2 つの角を 26px（`--app-radius-sheet-mobile`）で丸める。
  - 開くと、横から滑らせず濃度を上げて出る。  
    幅 48rem 以上では上端に墨の筆の線を 1 回引き、幅 48rem 未満では上端の筆の線を引かない。  
    指でなぞって閉じる操作は付けない。  
    面を指に付いて動かすと、[Design Doc の「動きを付けない所」](../DesignDoc.md#動きを付けない所) の位置を動かさない規則に反するため。
  - 中のファイルツリーでは、長い名前を 1 行で省略し、アイコンと名前の間を `--app-space-xs-sm` にする。  
    ドロワーから開いた「移動」のダイアログのツリーでは、長い名前を省略せず、アイコンと名前の間を `--app-space-xs` にする。  
    名前の欄の幅は 14rem までにする。
- 内容の制約: `title` を必ず渡す。  
  タイトルにはツールの名前を、`description` には何を選ぶかを書く。
  - 高さ 32rem 未満では `description` を出さない。
  - `initialFocus` に、開いたときにフォーカスを移す要素のセレクタを渡す。  
    ファイルツリーでは、選んでいる行に移す。
- キーボード: Esc キーで閉じる。  
  開いている間、Tab キーのフォーカスはドロワーの中に留まる。

### ConfirmDialog

- 使う場面: ファイルの削除のような、データを失う操作を確定する前の確認。  
  `Dialog` と `Button` を組む。
- 使わない場面と、代わりに使うもの: 戻せる操作には使わず、すぐに実行する。  
  確認のほかに入力を求めるなら、`Dialog` で組む。
- 変種: なし。  
  確定のボタンは `Button` の `danger` にする。
- 状態: 閉じている、開いている、確定の処理中。  
  確定の処理中は、確定のボタンを読み込み中にし、やめるのボタン、Esc キー、閉じるボタン、背景のクリックで閉じない。
- 内容の制約: タイトルと本文に、失うものの名前を入れる。  
  本文には、戻せないことを書く。  
  確定のボタンの文は、「削除する」のように操作の動詞にする。
- キーボード: 開くとやめるのボタンにフォーカスを当てる。  
  Enter キーを続けて押しても、誤って確定しないため。  
  ほかは `Dialog` の操作を継ぐ。

### EditorFrame

- 使う場面: コードを動かす画面と、スライドの Markdown を書く画面で、ファイルのタブと、エディタのエンジンと、下の状態の帯を置く。
- 使わない場面と、代わりに使うもの: 記事の中の書き換えないコードは、コードブロックで出す。
- 変種: コードの色のテーマ（`light`、`dark`）。  
  `onClose` を渡すとタブを閉じられる。  
  `minBodyHeight` に `none` を渡すと、エンジンを置く領域の最小の高さ（192px）を外し、枠を置く側の高さに合わせる。  
  入力欄を低くして結果の欄と縦に並べるときに使う。  
  `start` に渡した操作はファイルのタブの並びの左に置き、開いたファイルが無いときも帯を残して出す。  
  `actions` に渡した操作（「保存」、「差分」ボタン、操作案内の `HelpButton`）は、ファイルのタブの並びの右に置く。  
  `keepActions` に `true` を渡すと、開いたファイルが無くても帯を残して `actions` を置く。  
  `hideTabs` に `true` を渡すと、エンジンを作り直さずにファイルのタブの帯を隠す。  
  低い画面で入力している間に使う。  
  `withoutTabs` に `true` を渡すと、ファイルを開いているときにタブの一覧とタブのパネルを作らず、選んだファイルのエンジンだけを置き、`start` と `actions` を出さない。
  - ファイルのタブの文字は 13px の等幅にし、太さを標準にする。
  - エンジンを置く領域は、ペインの面（`surface-pane`）で塗る。
- 状態: 中身あり、ファイルを選んでいない空、起動を待つ空（`pending`）、読み込み中、エラー。  
  タブの選択、hover、フォーカスは `Tabs` のとおり。
  - 起動を待つ空（`pending`）に `content` を渡すと、空の面に中身を出す。
- 内容の制約: エンジンは関数の子として渡す。  
  枠はエンジンを選ばない。
- キーボード: `Tabs` の操作を継ぐ。  
  閉じられるタブは Delete キーで閉じる。

### TerminalFrame

- 使う場面: コードを動かす画面で、端末のエンジンを置く。
- 使わない場面と、代わりに使うもの: 実行の結果を文で知らせるだけなら `Notice`。
- 変種: コードの色のテーマ（`light`、`dark`）。  
  中身の上の行に並べる操作（`actions`）。  
  端末を足すボタンは、端末のタブの帯の `end` に置く（`Tabs`）。  
  中身の最小の高さはデフォルト 12rem で、`--terminal-frame-min-block-size` で替えられる。
- 状態: 中身あり、空、起動を待つ空（`pending`）、読み込み中、エラー。
- 内容の制約: エンジンは関数の子として渡す。  
  枠はエンジンを選ばない。
- キーボード: 枠は操作を持たない。

### TerminalKeyBar

- 使う場面: タッチ端末で、端末の下に、スマホのキーボードに無いキー（Ctrl、Alt、Shift、Enter、⌫、Tab、Esc、矢印、`|`、`/`、`~`、`-`）と、「選択」、「貼り付け」を並べる。
- 使わない場面と、代わりに使うもの: 端末の上に並べる操作（端末を消す、起動し直す）は、`TerminalFrame` の `actions`。  
  エディタの補助キーには使わない。  
  コードと SQL の入力欄には `EditorKeyBar` を使う。
- 変種: `onPaste` を渡すと「貼り付け」が出る。  
  クリップボードの文字を読めないブラウザでは渡さない。  
  `touchOnly` を `false` にすると、マウスで操作する端末でも出る。  
  カタログだけで使う。
- 状態: キーの行、修飾キー（Ctrl、Alt、Shift）を押した後、行の上の失敗の文（`message`）。
  - タッチ端末（`pointer: coarse`）だけで出す。  
    マウスで操作する端末は、キーボードの全てのキーを打てるため。
  - 1 行に並べ、収まらないキーは行を横スクロールして出す。  
    「選択」と「貼り付け」を左端に置く。
  - キーは枠線を引かず、`surface-pane` の行の上に `surface-pane-subtle` で塗った、角丸 `--app-radius-control-compact` のボタンにする。
  - 修飾キーを押した後は、背景を `primary-surface` にし、字の下に下線を引き、`aria-pressed` で押した状態を伝える（`STATE-NOT-COLOR-ONLY`）。  
    修飾キーは重ねて押せる。
- 密度: キーは高さと幅を 44px 以上、文字 13px の等幅にする。
  - apps/playground の ADR: [dense-text-and-targets](../../../apps/playground/adr/dense-text-and-targets.md)
- 内容の制約: キーを押した結果の文字列と、修飾キーと組む文字は、呼ぶ側が決める。  
  修飾キーは、次の 1 つの入力と組んだら呼ぶ側が外す。
- キーボード: キーは Tab キーで移り、Enter キーと Space キーで押す。  
  押しても、フォーカスを端末の入力欄に残す。  
  指で押したときにフォーカスが移ると、スマホのキーボードが閉じるため。

### EditorKeyBar

- 使う場面: コードと SQL の入力欄で、画面キーボードで入力している間に、記号と矢印キー、「取り消す」、右端の操作、「キーボードを閉じる」を並べる。
- 使わない場面と、代わりに使うもの: 端末には `TerminalKeyBar` を使う。  
  開いているファイルの切り替えと差分の操作は、`EditorFrame` の `actions` に置く。
- 変種: `actions` を渡すと、「キーボードを閉じる」の左に並べて右端に固定する。  
  「保存」と「実行」を渡す。  
  `actions` を省くと「キーボードを閉じる」だけを右端に置く。
- 状態: デフォルト、フォーカス。
  - 出すかどうかは呼ぶ側が決める。  
    コンポーネント自身は端末の種類で隠さない。
  - 左から Tab、`(`、`)`、`{`、`}`、`"`、`'`、`;`、`=`、`<`、`>`、`/`、`_`、左の矢印、右の矢印、上の矢印、下の矢印、取り消すの順に 1 行に並べ、収まらないキーは横スクロールする。  
    右端の `actions` と「キーボードを閉じる」は固定する。
  - 行の上端に `border` の 1px の罫を引き、`surface-pane` の行の上に、枠線を引かない `surface-pane-subtle` の角丸 `--app-radius-control-compact` のボタンを並べる。
- 密度: キーと「キーボードを閉じる」は高さと幅を 44px 以上、キーの文字は 13px の等幅にする。
  - apps/playground の ADR: [dense-text-and-targets](../../../apps/playground/adr/dense-text-and-targets.md)
- 内容の制約: キーを押したときの入力と編集、「キーボードを閉じる」を押したときの動作は、呼ぶ側が決める。
  - キーの並び（`fieldset`）の名前は「補助のキー」にし、矢印キーと「キーボードを閉じる」にも読み上げの名前を付ける。
- キーボード: 行のどこを押しても、フォーカスは移らない。  
  指で押したときにフォーカスが移ると、スマホのキーボードが閉じるため。
  - キーと「キーボードを閉じる」は Tab キーで移り、Enter キーと Space キーで押す。  
    フォーカスの輪は内側に引く（`data-focus-ring="inset"`）。

### PreviewFrame

- 使う場面: コードを動かす画面で、プレビューの URL の欄と iframe を置く。
- 使わない場面と、代わりに使うもの: 記事の中の図と画像は本文に置く。
- 変種: `onReload` を渡すと再読み込みのボタンが出る。  
  `onNavigate` を渡すと、URL の欄を書き換えられる。  
  `urlPlaceholder` を渡すと、URL が空のときに薄い文を出す。  
  `urlRef` を渡すと、枠の外の操作から URL の欄へフォーカスを移せる。
- 状態: 中身あり、空、起動を待つ空（`pending`）、読み込み中、エラー。
  - 読み込み中とエラーの知らせは枠の中央に置く（`isStatusCentered`）。  
    ほかの `ToolPane` では、読み込み中は左上、エラーの知らせは上端の左右中央に置く。  
    欄が低いときは、どちらの置き方でもエラーの知らせを先頭から出し、知らせの中を縦スクロールできる。
  - 帯には、再読み込み、URL の欄の順に並べる。
  - URL の欄とボタンは、上下の中央をそろえる。
  - 欄とボタンの間は 8px のままにする。  
    ボタンは枠を持たないため、欄の外へ 4px 広がるフォーカスの輪と枠が並ばないため。
  - Enter キーを押した後は、開けたかどうかにかかわらず、欄に開いている URL を出し直す。  
    Escape キーを押したときと、ページの中でフォーカスが欄から外れたときも、入力途中の文字を破棄して出し直す。  
    ウィンドウを切り替えただけのときは破棄しない。
- 内容の制約: iframe には `title` を付けて渡す。
- キーボード: ボタンは Enter キーと Space キーで押す。  
  キーボードの操作で再読み込みを押してボタンが消えるときは、フォーカスを URL の欄に移す。  
  URL の欄は、Enter キーで欄の URL を開き、Escape キーで入力途中の文字を破棄する。

### HttpExchangeList

- 使う場面: 送受信したリクエストとレスポンスを順に並べる。  
  当事者、メソッド、URL、状態コードを出す。
- 使わない場面と、代わりに使うもの: 1 件の HTTP 通信のヘッダと本文は `HttpExchangeDetail`。
- 状態: 行の選択、hover、フォーカス、空、起動を待つ空（`pending`）、読み込み中、エラー。  
  選んだ行は主の色の左の罫で示す。
  - 下の帯が面に重なる配置では、一覧の末尾に帯の高さの余白を持つ。  
    詳細と上下に並べるときは、一覧の末尾に余白を足さない。
- 内容の制約: 当事者の色は、区別の色を流れの中で 1 色ずつ固定して当てる。  
  1 つの流れの当事者は 6 つまでにする。  
  状態コードと当事者の名前は、色と一緒に文字で出す（`STATE-NOT-COLOR-ONLY`）。
- キーボード: 行は Enter キーと Space キーで選ぶ。

### HttpExchangeDetail

- 使う場面: 1 件の HTTP 通信のヘッダ、Cookie、本文を出す。
- 使わない場面と、代わりに使うもの: HTTP 通信の一覧は `HttpExchangeList`。
- 状態: 中身あり、HTTP 通信を選んでいない空、起動を待つ空（`pending`）、読み込み中、エラー。  
  届かなかったリクエストは、レスポンスのセクションを出さない。  
  Cookie のセクションは、Cookie があるときだけ出す。
- 内容の制約: 長い URL とヘッダの値は折り返し、本文はその枠の中だけで横スクロールする。  
  本文が横に続く間は、枠の右端を `code-surface` の色で薄くする。  
  実装は `HttpExchangeDetail.module.css` の `.body::after` で、色は `--app-scroll-fade-bg` の `code-surface`。
- キーボード: 開閉の要約は `Disclosure` のとおり。  
  本文の枠は Tab キーでフォーカスし、矢印キーでスクロールする。

### ConsoleEntryList

- 使う場面: コードを動かす画面で、Node のプロセスとプレビューの `console.*` の出力を起きた順に並べる。  
  行ごとに、ログレベルの印、時刻、値、出力元を出す。  
  時刻は印の右の、最小の幅を決めた列に置き、行をまたいで縦にそろえる。  
  出力元は右に寄せ、狭い幅では値の下へ折り返す。  
  時刻と出力元と、`Error` を開いたときのスタックの行は、`text-secondary` の色で値より薄く出す。  
  warn と error の行の面（`warning-surface`、`danger-surface`）の上でも 4.5:1 に届くことを、コントラストのチェックで確認する。
- 使わない場面と、代わりに使うもの: プロセスの出力のテキストをそのまま出すなら `TerminalFrame`。  
  HTTP 通信は `HttpExchangeList`。
- 変種: 最初に表示するログレベル（`defaultLevels`）。  
  渡さないと、全てのログレベルを表示する。
- 状態: 行あり、空、選んだログレベルの行が無い、起動を待つ空（`pending`）、読み込み中、エラー。  
  ログレベルのボタンが押されている状態と、値のツリーの開閉、hover、フォーカス。
  - ログレベルの色は [Design Doc の「コンソールのログレベルの色」](../DesignDoc.md#コンソールのログレベルの色) にある。  
    印の形と、読み上げる名前（`console.*` の名前の `error` など）を色に重ねる（`STATE-NOT-COLOR-ONLY`）。
  - ログレベルのボタンは、押されている状態を色のほかに枠の中の印で示し、ボタンにそのログレベルの行の数を出す。
  - 高さは呼ぶ側が決める。  
    高さを決めたときは、ログレベルのボタンを残して行の領域だけをスクロールさせる。
  - 行の領域そのものは、Tab キーの順に入れない。
  - 行の領域だけをスクロールさせるときは、親を高さの決まった縦方向の flex か grid にする。  
    `SplitPane` の領域に置くときは、`flex h-full flex-col` の要素で包む。
  - 高さを決めない親では、コンソールは行の数だけ伸び、行が増えてもページをスクロールしない。
  - 一番下を見ている間に行が増えると、DevTools のコンソールと同じく行の領域を一番下までスクロールする。  
    上へ戻して読んでいる間はスクロールしない。
  - 読み込み中、エラー、空（行が全て消えたとき）を挟むと、一番下を見ている扱いに戻し、行の領域を一番下までスクロールする。  
    上へ戻して読んでいた位置は残さない。
  - ログレベルを外して戻すと、その行の値のツリーは閉じた状態で出る。  
    読み込み中とエラーを挟んだときも同じ。
- 密度: `TEXT-MIN-SIZE` と `TARGET-SIZE` の例外。
  - apps/playground の ADR: [dense-text-and-targets](../../../apps/playground/adr/dense-text-and-targets.md)
  - 値の行は高さ 21px 以上で文字 12px（`--app-text-compact-size`）、ログレベルのボタンは高さ 28px 以上で文字 13px（`--app-text-label-compact-size`）にする。  
    ログレベルのボタンは、タッチ端末（`pointer: coarse`）では 44px にする。
  - 値のツリーは `TreeView` の `compact`（24px）にする。
- 内容の制約: 値は記録の形から `ConsoleValue` に変換して渡す。  
  行の数の上限と、上限を超えたときの古い行の扱いは、呼ぶ側が決める。
  - `time` は、全ての行に渡すか、全ての行で渡さない。  
    時刻の列は `time` のある行にだけ出るため、混ぜると値の左端がそろわない。
  - 値の深さ、要素の数、文字列の長さの上限も、呼ぶ側が決める。  
    コンポーネントは渡された値の全てをツリーにするため。
- キーボード: ログレベルのボタンは、Tab キーで移り、Enter キーと Space キーで押す。
  - 行の領域で Tab キーが止まるのは、行の 1 か所だけ。
    - 最初は一番新しい行に止まる。
    - その後は、最後にフォーカスが入った行に止まる。  
      行の中のツリーの項目にフォーカスが入ったときも、その行に止まる。
    - 止まる行が上限かフィルタで消えたときは、一番新しい行に止まる。
  - 行で上下の矢印キーを押すと前後の行へ、Home キーと End キーで最初と最後の行へ移る。  
    フォーカスした行は、ブラウザが行の領域の中に見えるまでスクロールする。
  - 配列、オブジェクト、`Error`、`Map`、`Set` の値は `TreeView` で表示する。  
    ツリーは Tab キーの順に入れず（`isTabStop`）、選ぶ操作を持たない。
  - 行で右の矢印キーか Enter キーを押すと、行の中の最初のツリーの最初の項目へ移る。  
    ツリーの中の操作は `TreeView` のとおりで、Enter キーと Space キーでも枝を開閉する。
  - 開いていないルートの項目で左の矢印キーを押すと、行へ戻る。  
    開いたルートでは、先に枝を閉じる。
  - ツリーの最初の項目で上の矢印キーを押すと、前のツリーの最後の項目か、前のツリーが無ければ行へ移る。  
    ツリーの最後の項目で下の矢印キーを押すと、次のツリーの最初の項目か、次のツリーが無ければ次の行へ移る。

### ThemeMenu

- 使う場面: ヘッダーや帯で、ページの明るさを選ぶ。
- 使わない場面と、代わりに使うもの: 「…」のメニューに明るさの項目を並べるときは `useThemeItems`。
- 変種: `density` と `triggerSize`（どちらも `ActionMenu` と同じ）。  
  `testId` を渡すと、項目の `data-testid` が `<testId>-<値>` になる。
- 状態: 「自動」「ライト」「ダーク」の今の値に印を付ける。  
  未選択は「自動」。  
  選ぶとページの明るさが替わり、保存される。
- 内容の制約: 開くボタンの名前は「明るさ: {今の値}」。  
  項目は固定の 3 つ。
- キーボード: `ActionMenu` に従う。

## パターン

`src/patterns/` に置くパターンは、まだ無い。  
コンポーネントの組み合わせが 2 つ以上の画面に出たら、目的、並べる領域と使うコンポーネント、狭い画面と広い画面での並び方を、ここに足す。

### コードを動かす画面の配置

- 目的: Node、SQL、Go のツールのページと記事の埋め込みで、ファイル、エディタ、端末、プレビュー、出力のペインを、画面の幅と高さに合わせて並べる。  
  未実装の図（draw.io、Excalidraw）とスライドのエディタでも、上の帯、下端の状態の行と浮かべる件数のボタン、狭い配置をこの規則にそろえる。
  - apps/playground の ADR: [narrow-layout](../../../apps/playground/adr/narrow-layout.md)
  - apps/playground の ADR: [flush-panes](../../../apps/playground/adr/flush-panes.md)
- 並べる領域と使うコンポーネント: ペインを `ToolPane` の面として間を空けずに並べ、`SplitPane` で仕切る。
  - PC の配置（幅 48rem 以上で、高さ 500px 以上）: 単独のページで教材を開いた画面は共通のヘッダーを置かず、教材名の帯を `main` の外に置いてページのヘッダーにする。  
    ペインを余白 `--app-space-md`、角丸 `--app-radius-sheet`、影と枠線の枠で囲み、ペインの角は丸めない。  
    単独のページで教材を開けないときとライセンスの画面は上に共通のヘッダーを置き、記事の埋め込みは枠で囲まない。  
    ペインを `SplitPane` で並べ、ファイル一覧の初期の幅は単独で 240px、記事で 200px にする。
  - 縦の狭い配置（幅 48rem 未満で、高さ 500px 以上）: ファイルツリーを `FileDrawer` で出し、ほかのペインを `PaneTabs` の下の帯で 1 つずつ出す。
  - 横の狭い配置（高さ 500px 未満）: `PaneTabs` の帯を左の縦の帯にする。  
    ページのタイトルは読み上げだけに残す。
  - 記事の埋め込み枠: 背景を出さず、ペインの面を埋め込み枠いっぱいに置いて角を丸めない。
    - 記事と接続していない埋め込み枠: 縦の狭い配置では `PaneTabs` の帯を埋め込み枠の上に置き、横の狭い配置では左の縦の帯にする。
    - 記事と接続した埋め込み枠: `controlsPanes` が真で記事のバーがペインを切り替える間は、幅と高さにかかわらず `PaneTabs` の帯を出さない。  
      `controlsPanes` が偽の間は、高さ 500px 以上なら幅にかかわらず上下の配置にし、高さ 500px 未満なら左の縦の帯にする。  
      単独の画面でも記事と接続した埋め込み枠でも、画面キーボードで入力している間は `controlsPanes` の値によらず `PaneTabs` の帯を隠し、キーボードを閉じると戻す。
- ペインの面: `ToolPane` は `surface-pane` の面にし、四方の枠を引かない。  
  角を丸めず、隣のペインとは間を空けずに 1px の罫で区切る。  
  罫は `SplitPane` が引く。
  - apps/playground の ADR: [flush-panes](../../../apps/playground/adr/flush-panes.md)
  - ハイコントラストのときだけ、面に 1px の枠を引く。  
    面の塗りが消え、ペインの区切りが見えなくなるため。
  - 見出しの帯を出さない。  
    タイトルは読み上げだけに残し、`section` の名前にする。
  - 操作は、中身の上の操作だけの 28px の行（タッチ端末では 44px）に右に寄せて置く。
  - ペインの中の罫は、タブの帯の下の罫だけにする。  
    操作の行の下、行番号の縦、下の状態の帯、プレビューの URL の帯の下には罫を引かない。
  - エラーの知らせは Tab キーでフォーカスを移せる領域にし、欄が低いと知らせの中を縦スクロールできる。  
    読み上げの名前は「{ペインのタイトル}の知らせ」とし、フォーカスの輪は中身の領域の内側に引く（`data-focus-ring="frame"`）。
  - 下の帯が面に重なる配置では、`footer` を帯の上に置き、そのとき中身は末尾の余白を足さない。
- タッチ端末: `pointer: coarse` の端末では、配置によらずペインの中の押せる要素を 44px 押せるようにする。  
  ボタン、アイコンボタン、タブの閉じるボタンは見た目を 32px にして押せる領域を見た目の外まで 44px に広げ、ツリーの行、タブの帯、操作の行、入力欄は見た目ごと 44px にする。  
  横に並ぶボタンは、押せる領域が重ならないよう、見た目の間を 12px 以上空ける。  
  コンポーネントが `@media (pointer: coarse)` で自分で大きさを替えるため、画面のコードは端末を見分けない。
  - apps/playground の ADR: [dense-text-and-targets](../../../apps/playground/adr/dense-text-and-targets.md)
  - ツールのページと、実行環境を埋め込んだ記事ページは、読み込みの初めに `@fukuemon/ui/ios-viewport` の `limitIosInputZoom` を呼ぶ。  
    この関数は、iOS と iPadOS のときだけ、13px の入力欄にフォーカスしたときの拡大を止める。
  - ルートの ADR: [no-input-zoom-on-ios](../../../docs/adr/no-input-zoom-on-ios.md)
- 配置の切り替え: 画面を回したときと、ウィンドウの大きさを変えたときに、配置を替える。  
  配置を替えても、端末の出力、ファイルの内容、エディタの元に戻す履歴は消えない。  
  端末の出力は実行環境が、ファイルの内容は実行環境のファイルと訪問者のファイルの保存が、エディタの状態はページの配置より上の入れ物が持つため。  
  SQL のペインの実行の結果は、PC の配置と狭い配置の間で替えると消える。

### 知らせの出し分け

- 目的: プレイグラウンドの作業画面で、ペインを押し下げずに、どの画面でも同じ規則で知らせを出す。
  - packages/ui の ADR: [floating-toast-and-anchored-notice](../adr/floating-toast-and-anchored-notice.md)
- 並べる領域と使うコンポーネント: 知らせの種類ごとに、次の表から選ぶ。

  | 知らせの種類                                 | Toast を出すか              | 件数のボタンに残るか                         | 消え方                                                                 |
  | -------------------------------------------- | --------------------------- | -------------------------------------------- | ---------------------------------------------------------------------- |
  | 完了（保存の完了など）                       | 出す（`Toast`）             | 残らない                                     | 4 秒で消える（「これまでの通知」に残さない）                           |
  | 「取り消す」付き（初期状態に戻した直後など） | 出す（`Toast`）             | 残らない                                     | 5 秒で消える（「これまでの通知」に残さない）                           |
  | 失敗・注意・お知らせ（一時的）               | 出す（`Toast`）             | 残らない                                     | 閉じるまで残る。閉じると「これまでの通知」に 20 件まで残る             |
  | 失敗・注意・お知らせ（継続する状態）         | 必要に応じて出す（`Toast`） | 残る（`NoticeCountButton` と `NoticePanel`） | 状態が解消するまで「今の状態」に残り、解消後は「これまでの通知」に移る |
  | ペインや結果の本文を置き換えるエラーと待ち   | 出さない（`Notice`）        | 残らない                                     | 本文が戻るまで残す                                                     |

- 読み上げ: `Toast` と継続する通知は、`ToastProvider` が常に置く `LiveRegion` で読み上げる。  
  失敗は `alert`、それ以外は `status` にする。  
  通知が出たときにフォーカスを移さない。
  - `Toast`、`NoticeCountButton`、`NoticePanel` の画面に出す要素には `role="alert"` と `role="status"` を付けない。
  - 本文を置き換える `Notice` は、失敗のときだけ `isAlert` で読み上げる。
- 同時に出す数と時間の制御: `Toast` は 1 件だけにする。  
  完了は 4 秒、「取り消す」付きは 5 秒で消す。  
  失敗・注意・お知らせは閉じるまで残す。  
  ポインタかフォーカスが Toast にある間と、`NoticePanel` を開いている間は時間を数えず、離れた後は残り時間を 1.5 秒以上にして数え直す。
  - 前の Toast への復帰: 失敗・注意・お知らせが出ている間に完了が出たときは、完了が消えた後に前の Toast へ戻す。
  - 通知の置き換え: 失敗・注意・お知らせの Toast が出ている間に別の失敗・注意・お知らせが出たときは、新しい通知に置き換え、前の通知は「これまでの通知」に入れる。  
    新しい通知が消えても、前の通知は帯に戻さない。
  - 「取り消す」付きの保護: 「取り消す」の付いた Toast が出ている間に別の通知が出ても置き換えない。  
    別の通知は読み上げと件数の更新だけを先に行い、「取り消す」の付いた Toast が消えてから帯に出す。
    - 完了、失敗の順で来たときは、完了は来たときに読み上げだけを行い、「取り消す」付きが消えた後に失敗だけを出す。
    - 完了が 2 件続いたときは、それぞれ来たときに読み上げを行い、「取り消す」付きが消えた後は後の 1 件だけを出す。  
      完了の後に 2 件目の「取り消す」付きが来たときは、待機列に同じ規則を順に適用し、2 件目の「取り消す」付きを出す。
- `Toast` と面の排他: `NoticePanel` を開いている間は、`Toast` を隠して時間計測を止め、閉じると出し直す。
  - 面を開いている間に出した知らせも、読み上げは出した時点で行い、画面には面を閉じてから出す。
  - 通知が出ても、`NoticePanel` は自動で開かない。
- 置き場と幅: `ToastViewport` は下端と、下端で避ける対象の 10px 上を下から順に探し、重ならない位置に `Toast` を置く。
  - 下端で避ける対象（`avoidBottom` props または `data-toast-avoid="bottom"`）は次のとおり。
    - 下端のバー
    - 状態の行
    - 浮かべた件数のボタン
    - 補助キーの帯
    - 端末の入力の行
    - 入力中のエディタの主のカーソルがある行
    - ページ送り
    - SQL の実行の行
    - 広い配置と上下の配置の下のパネルのタブの列
    - 端末の文字の面の下の行
  - `Toast` は避ける行の 10px 上に出るため、閉じるまでエディタの下の方の行が隠れることがある。
  - 下端で避ける対象とは別に避けたい操作の要素は、`avoidInteractive` props または `data-toast-avoid="interactive"` で指定する。
  - 下の候補に重ならない空きが無いときは、上の帯（`avoidTop` props または `data-toast-avoid="top"`）の 8px 下へ移す。
  - 上の帯の 8px 下でも重なるときは、下端で避ける対象と操作の要素の 8px 下にある空きを下から順に探す。
  - どの位置でも重なるときは、上の帯の 8px 下を含めて重なる対象が最も少ない位置を選ぶ。
  - `Toast` は PC（768px 以上）では中央に置き、幅を 520px までにする。
  - `Toast` はスマホ（768px 未満）では左右に 10px を空け、320px の幅でも文字が途切れず横にはみ出さない（`LAYOUT-OVERFLOW`）。
