import Brand from "./Brand";
import { useRef, useState } from "react";
export default function Showcase() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [tab, select] = useState("Controls"),
    [message, notify] = useState("");
  return (
    <main className="shell docs">
      <header className="row">
        <Brand />
        <button data-theme-toggle>Theme</button>
      </header>
      <h1>Component showcase</h1>
      <div role="tablist" aria-label="Components">
        {["Controls", "Data", "Feedback"].map((s, i) => (
          <button
            role="tab"
            aria-selected={s === tab}
            tabIndex={s === tab ? 0 : -1}
            key={s}
            onClick={() => select(s)}
            onKeyDown={(e) => {
              if (["ArrowLeft", "ArrowRight"].includes(e.key)) {
                const next = (i + (e.key === "ArrowLeft" ? 2 : 1)) % 3;
                select(["Controls", "Data", "Feedback"][next]);
                (
                  e.currentTarget.parentElement?.children[next] as HTMLElement
                )?.focus();
              }
            }}
          >
            {s}
          </button>
        ))}
      </div>
      <section role="tabpanel" className="card">
        {tab === "Controls" ? (
          <>
            <label>
              Key name
              <input placeholder="Production reports" />
            </label>
            <label>
              Format
              <select>
                <option>PDF</option>
                <option>PNG</option>
              </select>
            </label>
            <button
              className="button"
              onClick={() => dialog.current?.showModal()}
            >
              Open dialog
            </button>
          </>
        ) : tab === "Data" ? (
          <table>
            <caption>Example document states</caption>
            <thead>
              <tr>
                <th>Format</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>PDF</td>
                <td>
                  <span className="badge">Completed</span>
                </td>
              </tr>
            </tbody>
          </table>
        ) : (
          <>
            <div className="skeleton" aria-label="Loading" />
            <p className="message error">Example error · Enter a valid URL.</p>
            <button onClick={() => notify("Example draft saved.")}>
              Show notification
            </button>
            <p role="status">{message}</p>
          </>
        )}
      </section>
      <dialog ref={dialog}>
        <h2>Review settings</h2>
        <form method="dialog">
          <button autoFocus>Close</button>
        </form>
      </dialog>
    </main>
  );
}
