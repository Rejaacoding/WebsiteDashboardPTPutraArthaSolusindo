import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App.tsx";

const gfontLink = document.getElementById("pas-gfonts") as HTMLLinkElement | null;
if (gfontLink) {
  gfontLink.rel = "stylesheet";
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
