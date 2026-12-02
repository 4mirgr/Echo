import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles.css";

/** Loaded only after the entry has checked workstation capabilities. */
export function mountWorkstation(
  container: HTMLElement,
  onReady: () => void,
  onError: () => void,
): void {
  function ReadyWorkstation() {
    React.useEffect(onReady, []);
    return <App />;
  }
  const root = createRoot(container, { onUncaughtError: onError });
  root.render(
    <React.StrictMode>
      <ReadyWorkstation />
    </React.StrictMode>,
  );
}
