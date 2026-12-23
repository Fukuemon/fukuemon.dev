import "../playground.css";

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { LicensesPage } from "./LicensesPage";

const root = document.getElementById("root");
if (!root) throw new Error("#root が無い");

createRoot(root).render(
  <StrictMode>
    <LicensesPage search={window.location.search} />
  </StrictMode>,
);
