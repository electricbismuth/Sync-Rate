import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import SyncRateShell from "./SyncRateShell";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <SyncRateShell />
  </StrictMode>,
);
