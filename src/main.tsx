import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { initPaperTheme } from "./utils/paperTheme";
import App from "./App";

initPaperTheme();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
