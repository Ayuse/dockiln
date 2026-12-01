import {
  Award,
  BookOpen,
  Check,
  Layers3,
  PenTool,
  Sprout,
  Sun,
} from "lucide-react";
import "./document-sample.css";

export type SampleKind =
  "receipt" | "report" | "certificate" | "quote" | "invoice" | "monthly";

const samples = {
  receipt: {
    icon: Sprout,
    studio: "Fern Paper Co.",
    title: "Payment receipt",
    description:
      "Sample Fern Paper Co. receipt for order 1042. Two field journals at $18 each. Total paid $36.",
  },
  report: {
    icon: Layers3,
    studio: "Folio Desk",
    title: "Workspace activity",
    description:
      "Sample Folio Desk customer activity report for May. 18 projects and 64 exports, with weekly export totals of 12, 16, 14 and 22.",
  },
  certificate: {
    icon: BookOpen,
    studio: "Aster Workshop",
    title: "Certificate of completion",
    description:
      "Sample Aster Workshop certificate awarded to Jordan Ellis for completing Foundations of Editorial Design on May 28.",
  },
  quote: {
    icon: PenTool,
    studio: "Elm Type Studio",
    title: "Project proposal",
    description:
      "Sample Elm Type Studio proposal for the Tideway catalog. Layout design $800 and two proof rounds $200. Project quote $1,000.",
  },
  invoice: {
    icon: Layers3,
    studio: "Fieldstone Supply",
    title: "Invoice",
    description:
      "Sample Fieldstone Supply invoice for order 2036. Six desk trays at $24 each and shipping of $8. Balance due $152.",
  },
  monthly: {
    icon: Sun,
    studio: "Lumen Studio",
    title: "Monthly client report",
    description:
      "Sample Lumen Studio June client report. Delivered four landing pages, six email layouts and two product guides, for 12 deliverables.",
  },
} as const;

function LineItems({
  rows,
  total,
}: {
  rows: string[][];
  total: [string, string];
}) {
  return (
    <div className="ds-ledger">
      {rows.map(([item, value]) => (
        <div className="ds-line" key={item}>
          <span>{item}</span>
          <span>{value}</span>
        </div>
      ))}
      <div className="ds-total">
        <span>{total[0]}</span>
        <strong>{total[1]}</strong>
      </div>
    </div>
  );
}

const weeks = [12, 16, 14, 22];

export default function DocumentSample({ kind }: { kind: SampleKind }) {
  const { icon: Mark, studio, title, description } = samples[kind];
  return (
    <div className={`ds-frame ds-${kind}`} role="img" aria-label={description}>
      <div className="ds-paper" aria-hidden="true">
        <div className="ds-letterhead">
          <span className="ds-studio">
            <Mark size={16} strokeWidth={2.3} />
            {studio}
          </span>
          <span className="ds-sample-label">Sample</span>
        </div>
        <strong className="ds-title">{title}</strong>
        {kind === "receipt" && (
          <>
            <span className="ds-detail">Order #1042 · 04 June</span>
            <LineItems
              rows={[["Field journal × 2", "$36.00"]]}
              total={["Paid in full", "$36.00"]}
            />
            <span className="ds-receipt-stamp">
              <Check size={14} /> Payment received
            </span>
          </>
        )}
        {kind === "report" && (
          <>
            <span className="ds-detail">May activity summary</span>
            <div className="ds-stats">
              <span>
                <b>18</b> projects
              </span>
              <span>
                <b>64</b> exports
              </span>
            </div>
            <div className="ds-chart">
              {weeks.map((count, i) => (
                <div key={i}>
                  <i style={{ height: `${count * 2}px` }} />
                  <span>W{i + 1}</span>
                </div>
              ))}
            </div>
          </>
        )}
        {kind === "certificate" && (
          <>
            <span className="ds-detail">Awarded to</span>
            <span className="ds-recipient">Jordan Ellis</span>
            <span className="ds-course">Foundations of Editorial Design</span>
            <span className="ds-award">
              <Award size={26} strokeWidth={1.45} />
              28 May
            </span>
          </>
        )}
        {kind === "quote" && (
          <>
            <span className="ds-detail">
              Prepared for Tideway · Catalog design
            </span>
            <LineItems
              rows={[
                ["Layout design", "$800"],
                ["Two proof rounds", "$200"],
              ]}
              total={["Project quote", "$1,000"]}
            />
          </>
        )}
        {kind === "invoice" && (
          <>
            <span className="ds-detail">INV-2036 · Order #2036</span>
            <LineItems
              rows={[
                ["Desk tray × 6", "$144.00"],
                ["Shipping", "$8.00"],
              ]}
              total={["Balance due", "$152.00"]}
            />
          </>
        )}
        {kind === "monthly" && (
          <>
            <span className="ds-detail">June · Creative production</span>
            <div className="ds-month-total">
              <b>12</b> deliverables
            </div>
            <div className="ds-breakdown">
              {[
                ["Landing pages", 4],
                ["Email layouts", 6],
                ["Product guides", 2],
              ].map(([name, n]) => (
                <div key={name}>
                  <span>{name}</span>
                  <i style={{ width: `${Number(n) * 12}%` }} />
                  <b>{n}</b>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
