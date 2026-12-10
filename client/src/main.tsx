// The starting point: puts the <App /> component into the <div id="root"> of index.html.
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App.tsx";

// The "!" tells TypeScript the element exists (it is in index.html), so it is never null
createRoot(document.getElementById("root")!).render(
  // StrictMode runs extra checks while developing (it does nothing in the live site)
  <StrictMode>
    <App />
  </StrictMode>,
);
