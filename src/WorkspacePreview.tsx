import { FileText, GitBranch, List } from "lucide-react";
import sample from "./workspace-sample.json";
import "./workspace-preview.css";

export default function WorkspacePreview() {
  return (
    <section
      className="ws-preview mk-width"
      id="workspace-preview"
      aria-labelledby="ws-preview-heading"
    >
      <h2 id="ws-preview-heading">From saved layout to finished file</h2>
      <p className="ws-intro">
        This sample workspace published two versions of its invoice. The API
        used version {sample.versions[0].version} to generate the PDF below.
      </p>
      <div className="ws-preview-grid">
        <figure className="ws-document">
          <div className="ws-file-heading">
            <FileText size={18} aria-hidden="true" />
            {sample.title}
          </div>
          <div className="ws-paper-stage">
            <img
              src="/workspace-sample.webp"
              width="1180"
              height="548"
              loading="lazy"
              alt="Generated Studio North invoice with $450 for editorial design and $100 for a proof round. Balance due $550."
            />
          </div>
          <figcaption>
            <span>
              {sample.format} · Version {sample.versions[0].version}
            </span>
            <a href="/workspace-sample.pdf">Open sample PDF</a>
          </figcaption>
        </figure>
        <div className="ws-records">
          <h3>
            <GitBranch size={18} aria-hidden="true" /> Published versions
          </h3>
          <p>
            Footer text saved with each revision of <code>{sample.slug}</code>.
          </p>
          <dl className="ws-versions">
            {sample.versions.map(({ version, footer }) => (
              <div key={version}>
                <dt>Version {version}</dt>
                <dd>
                  <code>{footer}</code>
                </dd>
              </div>
            ))}
          </dl>
          <h3>
            <List size={18} aria-hidden="true" /> Request history
          </h3>
          <p>
            Selected method, route and status fields from{" "}
            <code>GET /v1/logs</code> in the same workspace.
          </p>
          <table
            className="ws-requests"
            aria-label="Recorded sample workspace requests"
          >
            <thead>
              <tr>
                <th>Method</th>
                <th>Route</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {sample.requests.map(({ method, route, status }) => (
                <tr key={route}>
                  <td>{method}</td>
                  <td>{route}</td>
                  <td>{status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
