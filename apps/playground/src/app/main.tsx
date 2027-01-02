import "../playground.css";

import { changeTheme } from "@fukuemon/ui/color-theme";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import {
  articleLink,
  watchBottomRoom,
  watchEditorUse,
} from "../infrastructure/article-link/article-connection";
import { listenToArticle } from "../infrastructure/article-link/article-link";
import { watchStandaloneTyping } from "../shared/layout/standalone-typing.adapter";
import { CodePage } from "./CodePage";

const embedded = window.self !== window.top;
// constraint: 記事は iframe の load で送るので、描画の後でなく読み込みの時点で登録する
if (embedded) {
  document.documentElement.dataset["embedded"] = "";
  listenToArticle((message) => {
    if (message.type === "set-theme")
      changeTheme(document.documentElement, () => localStorage, message.theme);
    else articleLink.receive(message);
  });
  watchEditorUse(document);
  watchBottomRoom(document);
} else {
  watchStandaloneTyping();
}

const root = document.getElementById("root");
if (!root) throw new Error("#root が無い");

createRoot(root).render(
  <StrictMode>
    <CodePage embedded={embedded} search={window.location.search} />
  </StrictMode>,
);
