import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../theme.css";
import { SettingsApp } from "./Settings";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <SettingsApp />
  </StrictMode>,
);
