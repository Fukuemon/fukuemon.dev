import { ActionMenu, type ActionMenuItem } from "../../base/ActionMenu/ActionMenu";
import type { ElementMark } from "../../base/element-mark";
import { IconButton } from "../../base/IconButton/IconButton";
import { type TreeNode, TreeView } from "../../base/TreeView/TreeView";
import { ToolPane, type ToolPaneState } from "../ToolPane/ToolPane";
import { withIcons } from "./FileTreeIcons";
import { withMuted } from "./FileTreeMuted";
import { withStates } from "./FileTreeStates";
import styles from "./FileTree.module.css";
import { find } from "./file-tree-model";
import { MoveDialog } from "./MoveDialog";
import { useFileTreeEditing } from "./useFileTreeEditing";
import { useFileTreeMove } from "./useFileTreeMove";

/**
 * 作成と名前の変更の結果。呼ぶ側は、受け入れたときは、作った項目か名前を変えた項目の id を返す。
 * 呼ぶ側の規則で名前を断るときは、理由の文を返す。FileTree は欄を開いたまま、欄の下に理由を出す。
 * 保存を待つときも、id は先に返す。FileTree は、利用者が木を操作するか、フォーカスがほかへ移るまでの間に、その項目が木に出たら、フォーカスをその項目へ移す。保存の失敗は、呼ぶ側が出す。
 */
export type FileTreeResult = { id: string } | { error: string };

/** 呼ぶ側が非同期に決めるときは、Promise で返す。FileTree は、決まるまで欄を開いたまま、確定を重ねて受けない。 */
export type FileTreeOutcome = FileTreeResult | Promise<FileTreeResult>;

/** 項目の印。inner は、中に変更か新規のファイルがあるディレクトリである。 */
export type FileTreeState = {
  unsaved?: boolean | undefined;
  change?: "add" | "change" | "inner" | undefined;
};

/** FileTree の props。作成、名前の変更、移動、削除は、対応する関数を渡した操作だけを画面に出す。title を省くと「ファイル」になる。 */
export type FileTreeProps = {
  title?: string | undefined;
  /** ファイルとディレクトリの木。children を持つ項目がディレクトリである。項目の名前は label で描き、content を使わない。 */
  items: readonly TreeNode[];
  selectedId?: string | undefined;
  /** 開いているファイル。主の色の面と `aria-current` で示し、選んだ項目の灰色の面と分ける。 */
  currentId?: string | undefined;
  /** 項目の id ごとの印。ディレクトリの印は、閉じている間だけ出す。 */
  fileStates?: ReadonlyMap<string, FileTreeState> | undefined;
  /** 名前を薄い色で出す項目の id。アイコン、印、ディレクトリの中の項目の色は変えない。木に無い id は無視する。 */
  mutedIds?: readonly string[] | undefined;
  onSelect: (id: string) => void;
  defaultExpandedIds?: readonly string[] | undefined;
  /** 渡すと、新しいファイルのボタンを出す。parentId は、選んだディレクトリか、選んだファイルのディレクトリである。 */
  onCreate?: ((name: string, parentId: string | undefined) => FileTreeOutcome) | undefined;
  /** 渡すと、新しいディレクトリのボタンを出す。parentId は onCreate と同じ決め方である。 */
  onCreateDirectory?: ((name: string, parentId: string | undefined) => FileTreeOutcome) | undefined;
  /** 渡すと、選んだ項目の操作のメニューに、名前の変更を足す。名前を変えずに確定したときは呼ばない。 */
  onRename?: ((id: string, name: string) => FileTreeOutcome) | undefined;
  /**
   * 渡すと、選んだ項目の操作のメニューに「移動」を足し、マウスのドラッグ＆ドロップでも移せるようにする。parentId は移す先のディレクトリで、根は undefined である。
   * FileTree は、いまの親へ移すときは呼ばず、ディレクトリを自分の中へ移すときと、移す先に同じ名前の項目があるときは、呼ばずに理由を出す。
   * 受け入れたときは、移した項目の新しい id を返す。FileTree は、その項目が木に出たら、移す先を開いてフォーカスを移す。
   */
  onMove?: ((id: string, parentId: string | undefined) => FileTreeOutcome) | undefined;
  /**
   * 渡すと、false を返すディレクトリとその下を、移す先にしない。移す先を選ぶダイアログの木に出さず、ドラッグ＆ドロップでは落とす先にしない。
   * 呼ぶ側が中身を一覧に出さないディレクトリ（node_modules）に使う。
   */
  canMoveInto?: ((directoryId: string) => boolean) | undefined;
  /** 渡すと、選んだ項目の操作のメニューに、削除を足し、木の項目の Delete のキーでも呼ぶ。確認は呼ぶ側が行う。 */
  onDelete?: ((id: string) => void) | undefined;
  /** 渡すと、木の代わりに、待っている間の空の中身、読み込み中、エラーのどれかを出す。 */
  state?: Extract<ToolPaneState, { kind: "pending" | "loading" | "error" }> | undefined;
  /** true のときは、面を地の色で塗り、隣のエディタと塗りで分ける。PC の配置で、画面の左に並べるときに使う。 */
  sidebar?: boolean | undefined;
  /** 移す先を選ぶダイアログと、そのボタンに付ける `data-testid`。 */
  testIds?:
    | {
        moveDialog: string;
        moveConfirm: string;
        moveCancel: string;
        moveTitle?: string | undefined;
        moveTree?: string | undefined;
        moveError?: string | undefined;
      }
    | undefined;
  /** 移す先を選ぶダイアログと、その要素の構成要素の目印。 */
  marks?:
    | {
        moveDialog?: ElementMark | undefined;
        moveConfirm?: ElementMark | undefined;
        moveCancel?: ElementMark | undefined;
        moveTitle?: ElementMark | undefined;
        moveTree?: ElementMark | undefined;
        moveError?: ElementMark | undefined;
      }
    | undefined;
};

/**
 * ファイルとディレクトリの一覧と、ファイルとディレクトリの作成、名前の変更、削除の操作。TreeView と ActionMenu を組む。
 * 作成は、題の右のボタンから、選んだディレクトリ（ファイルを選んでいるときは、そのファイルのディレクトリ）の子の先頭に、名前の欄の行を足して行う。
 * 名前の変更は、木の項目の F2 のキーか、選んだ項目の操作のメニューから、その行の名前を欄に替えて行う。ファイルは拡張子の前までを選んで始める。
 * 名前の欄の確定、やめる、誤りの表示は NameField のとおりで、欄を外した後は、フォーカスを木の項目へ戻す。
 * Delete のキーを押すと、その項目で onDelete を呼ぶ（onDelete を渡したとき）。確認のダイアログは呼ぶ側が開く。
 *
 * @param props - ファイルの木と印、選択、操作ごとの関数
 * @returns 題と操作のボタンを持つ ToolPane の要素。state を渡すと、木の代わりにその中身を出す。state を省き items が空のときは「ファイルがありません。」を出す。ただし、最初の項目を足している間と、足した項目が items に入るのを待つ間は、木を描く
 * @example
 * ```tsx
 * <FileTree
 *   items={[{ id: "src", label: "src", children: [{ id: "src/index.ts", label: "index.ts" }] }]}
 *   selectedId={selectedId}
 *   onSelect={setSelectedId}
 *   onRename={(id, name) =>
 *     name.endsWith(".bak") ? { error: ".bak で終わる名前は使えません" } : { id: renameFile(id, name) }
 *   }
 * />
 * ```
 */
export function FileTree({
  title = "ファイル",
  items,
  selectedId,
  currentId,
  fileStates,
  mutedIds,
  onSelect,
  defaultExpandedIds,
  onCreate,
  onCreateDirectory,
  onRename,
  onMove,
  canMoveInto = () => true,
  onDelete,
  state,
  sidebar = false,
  testIds,
  marks,
}: FileTreeProps) {
  const selected = selectedId === undefined ? undefined : find(items, selectedId);
  const {
    editor,
    isEditing,
    isAwaitingFirst,
    focusAfterEdit,
    createButtons,
    startRename,
    startCreate,
  } = useFileTreeEditing({ items, selected, onCreate, onCreateDirectory, onRename });
  const {
    movingItem,
    moveError,
    revealId,
    clearReveal,
    isMoveTarget,
    move,
    drop,
    openDialog,
    closeDialog,
  } = useFileTreeMove({ items, canMoveInto, onMove });

  const menuItems: ActionMenuItem[] = [];
  if (selected && onRename) {
    menuItems.push({
      id: "rename",
      label: "名前を変える",
      onSelect: () => startRename(selected.node.id),
    });
  }
  if (selected && onMove) {
    menuItems.push({
      id: "move",
      label: "移動",
      onSelect: () => openDialog(selected.node.id),
    });
  }
  if (selected && onDelete) {
    menuItems.push({
      id: "delete",
      label: "削除",
      isDanger: true,
      onSelect: () => onDelete(selected.node.id),
    });
  }

  // 空の木でも、最初の項目を作る欄を出すために、作っている間と、作った項目を待つ間は木を描く
  const paneState: ToolPaneState =
    state ??
    (items.length === 0 && !isEditing && !isAwaitingFirst
      ? { kind: "empty", message: "ファイルがありません。" }
      : { kind: "ready" });

  return (
    <ToolPane
      actions={
        <>
          {onCreate !== undefined && (
            <IconButton
              icon={
                <svg aria-hidden="true" height="16" viewBox="0 0 20 20" width="16">
                  <path d="M10 4v12M4 10h12" fill="none" stroke="currentColor" strokeWidth="1.5" />
                </svg>
              }
              density="compact"
              label="新しいファイル"
              onClick={() => startCreate("file")}
              ref={(element) => {
                if (element) createButtons.current.set("file", element);
                else createButtons.current.delete("file");
              }}
            />
          )}
          {onCreateDirectory !== undefined && (
            <IconButton
              icon={
                <svg aria-hidden="true" height="16" viewBox="0 0 20 20" width="16">
                  <path
                    d="M2.5 5.5h5l1.5 2h8.5v8h-15zM10 9.5v4M8 11.5h4"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                  />
                </svg>
              }
              density="compact"
              label="新しいディレクトリ"
              onClick={() => startCreate("directory")}
              ref={(element) => {
                if (element) createButtons.current.set("directory", element);
                else createButtons.current.delete("directory");
              }}
            />
          )}
          {menuItems.length > 0 && selected && (
            <ActionMenu
              density="compact"
              items={menuItems}
              label={`${selected.node.label} の操作`}
            />
          )}
        </>
      }
      state={paneState}
      surface={sidebar ? "sidebar" : "plain"}
      title={title}
    >
      <div className={styles["scroller"]}>
        <TreeView
          defaultExpandedIds={defaultExpandedIds}
          density="compact"
          editor={editor}
          focusAfterEdit={focusAfterEdit}
          appearance="outline"
          currentId={currentId}
          items={withMuted(withStates(withIcons(items), fileStates), mutedIds)}
          label={title}
          onRequestDelete={onDelete}
          canDropOn={isMoveTarget}
          onDropItem={onMove && drop}
          onRequestRename={onRename ? startRename : undefined}
          onSelect={onSelect}
          onRevealed={clearReveal}
          revealId={revealId}
          selectedId={selectedId}
          textSize="body-compact"
        />
      </div>
      {moveError !== undefined && (
        <p className={styles["moveError"]} role="alert">
          {moveError}
        </p>
      )}
      {movingItem && (
        <MoveDialog
          initialParentId={movingItem.parent?.id}
          item={movingItem.node}
          items={items}
          canMoveInto={canMoveInto}
          onClose={closeDialog}
          marks={marks}
          testIds={testIds}
          onMove={(parentId) => {
            const outcome = move(movingItem.node.id, parentId);
            const close = (problem: string | undefined) => {
              if (problem === undefined) closeDialog();
              return problem;
            };
            return outcome instanceof Promise ? outcome.then(close) : close(outcome);
          }}
        />
      )}
    </ToolPane>
  );
}
