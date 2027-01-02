import type { PlaygroundProject } from "@fukuemon/playground-project";

import packageLock from "../locks/react-hono/package-lock.json?raw";
import { INDEX_HTML, MAIN, STYLE } from "./react-entry";

const REACT_HONO_PACKAGE = {
  name: "playground-react-hono",
  private: true,
  type: "module",
  scripts: { dev: "vite" },
  dependencies: { hono: "4.13.19", react: "19.3.1", "react-dom": "19.3.1" },
  devDependencies: {
    "@hono/vite-dev-server": "0.26.1",
    "@vitejs/plugin-react": "6.3.1",
    vite: "8.4.1",
  },
};

const JSON_INDENT = 2;

const REACT_HONO_VITE_CONFIG = `import devServer from "@hono/vite-dev-server";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [
    react(),
    // /api/ で始まるパスだけを Hono に渡し、ほかは Vite が画面を返す
    devServer({ entry: "server/index.ts", exclude: [/^(?!\\/api\\/).*/] }),
  ],
  // ログの端末はほかのプロセスと共有するので、画面を消さない
  clearScreen: false,
});
`;

const REACT_HONO_SERVER = `import { Hono } from "hono";

export type Note = { id: number; text: string };

// メモはメモリに持つので、開発サーバーを起動し直すか、このファイルを保存すると初期の 3 件に戻る
let notes: Note[] = [
  { id: 1, text: "牛乳を買う" },
  { id: 2, text: "Hono のルートを読む" },
  { id: 3, text: "React のフォームを直す" },
];
let nextId = 4;

const app = new Hono();

app.get("/api/notes", (c) => c.json(notes));

app.post("/api/notes", async (c) => {
  const body = (await c.req.json().catch(() => null)) ?? {};
  const text = typeof body.text === "string" ? body.text.trim() : "";
  if (text === "") return c.json({ error: "メモが空です" }, 400);
  const note = { id: nextId++, text };
  notes.push(note);
  return c.json(note, 201);
});

app.delete("/api/notes/:id", (c) => {
  const id = Number(c.req.param("id"));
  if (!notes.some((note) => note.id === id)) {
    return c.json({ error: "メモが見つかりません" }, 404);
  }
  notes = notes.filter((note) => note.id !== id);
  return c.body(null, 204);
});

export default app;
`;

const REACT_HONO_API = `import type { Note } from "../server/index.ts";

// Hono の /api/notes を呼ぶ関数。失敗したときは、画面に出す文を持つ Error を投げる
async function request(path: string, init?: RequestInit) {
  const response = await fetch(path, init);
  if (!response.ok) {
    const body: { error?: string } = await response.json().catch(() => ({}));
    throw new Error(body.error ?? "通信に失敗しました（" + response.status + "）");
  }
  return response;
}

export const fetchNotes = async (): Promise<Note[]> => (await request("/api/notes")).json();

export const createNote = async (text: string): Promise<Note> => {
  const response = await request("/api/notes", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
  });
  return response.json();
};

export const deleteNote = async (id: number) => {
  await request("/api/notes/" + id, { method: "DELETE" });
};
`;

const REACT_HONO_APP = `import { useEffect, useState } from "react";

import type { Note } from "../server/index.ts";
import { createNote, deleteNote, fetchNotes } from "./api.ts";
import { NoteForm } from "./NoteForm.tsx";
import { NoteList } from "./NoteList.tsx";

export function App() {
  const [notes, setNotes] = useState<Note[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    // 後始末の後に返った古い一覧は、画面に反映しない
    let ignore = false;
    fetchNotes()
      .then((data) => !ignore && setNotes(data))
      .catch((e: Error) => !ignore && setError(e.message))
      .finally(() => !ignore && setLoading(false));
    return () => {
      ignore = true;
    };
  }, []);

  // 追加できたかを返し、フォームは成功したときだけ入力欄を空にする
  async function add(text: string) {
    setError("");
    try {
      const note = await createNote(text);
      setNotes((current) => [...current, note]);
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    }
  }

  async function remove(id: number) {
    setError("");
    try {
      await deleteNote(id);
      setNotes((current) => current.filter((note) => note.id !== id));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <main>
      <h1>メモ帳</h1>
      <NoteForm onAdd={add} disabled={loading} />
      {error && <p role="alert">{error}</p>}
      {loading ? <p>読み込み中…</p> : <NoteList notes={notes} onDelete={remove} />}
    </main>
  );
}
`;

const REACT_HONO_FORM = `import { useState, type SubmitEvent } from "react";

type Props = { onAdd: (text: string) => Promise<boolean>; disabled: boolean };

// 一覧を読み込む間は、追加した結果が読み込んだ一覧で消えないように、disabled で追加を止める
export function NoteForm({ onAdd, disabled }: Props) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled || sending || text.trim() === "") return;
    setSending(true);
    // 失敗したときは、書いた本文を残して送り直せるようにする
    if (await onAdd(text)) setText("");
    setSending(false);
  }

  return (
    <form onSubmit={submit} style={{ display: "flex", gap: "0.5rem", marginBottom: "1rem" }}>
      <input
        aria-label="メモ"
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder="メモを書く"
        disabled={disabled || sending}
        style={{ flex: 1 }}
      />
      <button type="submit" disabled={disabled || sending}>
        追加
      </button>
    </form>
  );
}
`;

const REACT_HONO_LIST = `import type { Note } from "../server/index.ts";

type Props = { notes: Note[]; onDelete: (id: number) => void };

export function NoteList({ notes, onDelete }: Props) {
  if (notes.length === 0) return <p>メモはありません。</p>;
  return (
    <ul>
      {notes.map((note) => (
        <li key={note.id}>
          <span style={{ flex: 1 }}>{note.text}</span>
          <button type="button" onClick={() => onDelete(note.id)}>
            削除
          </button>
        </li>
      ))}
    </ul>
  );
}
`;

/** React の画面と Hono の API を、1 つの Vite の開発サーバー（5173 番）で動かすプロジェクト。 */
export const reactHonoProject = {
  tool: "node",
  version: "sample-1",
  files: {
    "package.json": JSON.stringify(REACT_HONO_PACKAGE, null, JSON_INDENT) + "\n",
    "package-lock.json": packageLock,
    "vite.config.ts": REACT_HONO_VITE_CONFIG,
    "index.html": INDEX_HTML.replace(
      "<title>React（Vite）</title>",
      "<title>React と Hono</title>",
    ),
    "server/index.ts": REACT_HONO_SERVER,
    "src/main.tsx": MAIN,
    "src/App.tsx": REACT_HONO_APP,
    "src/api.ts": REACT_HONO_API,
    "src/NoteForm.tsx": REACT_HONO_FORM,
    "src/NoteList.tsx": REACT_HONO_LIST,
    "src/style.css": STYLE,
  },
  open: "src/App.tsx",
  start: [{ command: "npm", args: ["run", "dev"], name: "開発サーバー" }],
} satisfies PlaygroundProject;
