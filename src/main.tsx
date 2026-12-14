import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { registerSW } from "virtual:pwa-register";

import { App } from "./app/App";

import "@/app/styles/index.css";

const container = document.getElementById("root");

if (!container) {
  throw new Error("Root element #root not found");
}

registerSW({ immediate: true });

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
