import type { ReactNode } from "react";
import { Check, SunMoon } from "lucide-react";
import Brand from "./Brand";
export default function AuthShell({ children }: { children: ReactNode }) {
  return (
    <main className="auth-shell">
      <aside className="auth-story" aria-label="About DocKiln">
        <Brand />
        <div className="auth-pitch">
          <h2>
            Your documents.
            <br />
            <span>Ready to deliver.</span>
          </h2>
          <p>
            Take a document from its first template to the PDF your customer
            receives.
          </p>
          <ul>
            {[
              "Design and version reusable templates",
              "Generate PDFs from your own data",
              "Connect your workflow with the REST API",
            ].map((item) => (
              <li key={item}>
                <Check aria-hidden="true" />
                {item}
              </li>
            ))}
          </ul>
        </div>
        <small>© {new Date().getFullYear()} DocKiln</small>
      </aside>
      <section className="auth-side" aria-labelledby="auth-title">
        <header className="auth-utility">
          <div className="auth-mobile-brand">
            <Brand />
          </div>
          <button
            type="button"
            data-theme-toggle
            aria-label="Switch color theme"
          >
            <SunMoon aria-hidden="true" />
          </button>
        </header>
        {children}
      </section>
    </main>
  );
}
