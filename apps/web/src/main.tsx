import { createRoot } from "react-dom/client";
import "./styles.css";

const root = document.getElementById("root");

if (!root) {
  throw new Error("Bytecraft requires a root element.");
}

createRoot(root).render(
  <main className="mx-auto max-w-3xl px-6 py-16">
    <h1 className="text-3xl font-semibold tracking-tight">Bytecraft LoRaWAN</h1>
    <p className="mt-3">
      Management workflows are pending upstream integration.
    </p>
  </main>,
);
