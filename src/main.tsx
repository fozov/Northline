import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./theme.css";
import { Island } from "./island/Island";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Island />
  </StrictMode>,
);
