"use client";

import { useState } from "react";
import demo from "../demo.json";
import { Mark } from "./mark";

type Row = (typeof demo.rows)[number];

const LARGEST = Math.max(...demo.rows.map((row) => row.before));
const count = (tokens: number) => (tokens < 1_000 ? String(tokens) : `${(tokens / 1_000).toFixed(1)}k`);
const width = (tokens: number) => `${Math.max(1.5, (tokens / LARGEST) * 100)}%`;

function Result({ row, onRead, wasRead }: { row: Row; onRead: () => void; wasRead: boolean }) {
  return (
    <div className="lab-result">
      {row.fate === "shortened" ? (
        <pre tabIndex={0} aria-label="What the model now sees">{row.text}</pre>
      ) : (
        row.text && <code>{row.text}</code>
      )}
      <p>
        {row.why}
        {row.range && (
          <button type="button" onClick={onRead} disabled={wasRead}>
            {wasRead ? "Read back below" : "Read it back"}
          </button>
        )}
      </p>
    </div>
  );
}

/** A sample session run through the real planner. `scripts/demo.ts` generates the data. */
export function ShakeLab() {
  const [shakes, setShakes] = useState(0);
  const [shaken, setShaken] = useState(false);
  const [reads, setReads] = useState<readonly Row[]>([]);

  const tokens = (shaken ? demo.tokensAfter : demo.tokensBefore) + reads.reduce((sum, row) => sum + row.before, 0);
  const shake = () => {
    setShaken(true);
    setShakes((n) => n + 1);
  };
  const reset = () => {
    setShaken(false);
    setReads([]);
  };

  return (
    <section className="lab not-prose" data-shaken={shaken} aria-label="Interactive example of a shake">
      <header>
        <Mark rattle={shakes} />
        <div className="lab-meter">
          <span>
            Context <strong>~{count(tokens)}</strong> tokens
          </span>
          <div>
            <i style={{ width: `${(tokens / demo.tokensBefore) * 100}%` }} />
          </div>
        </div>
        {shaken ? (
          <button type="button" className="ghost" onClick={reset}>
            Start over
          </button>
        ) : (
          <button type="button" onClick={shake}>
            Run /shake
          </button>
        )}
      </header>
      <ol>
        {demo.rows.map((row) => {
          const changed = shaken && row.fate !== "kept";
          return (
            <li key={`${row.who}-${row.label}-${row.before}`} data-who={row.who} data-fate={shaken ? row.fate : undefined}>
              <span className="lab-who">{row.who === "tool" ? "tool" : row.who === "you" ? "you" : "pi"}</span>
              <div className="lab-body">
                <div className="lab-label">
                  <span>{row.label}</span>
                  <span className="lab-count">{changed ? `${count(row.before)} → ${count(row.after)}` : count(row.before)}</span>
                </div>
                {(row.who === "tool" || row.who === "thinks") && (
                  <i className="lab-bar" style={{ width: width(changed ? row.after : row.before) }} />
                )}
                {changed && (
                  <Result row={row} wasRead={reads.includes(row)} onRead={() => setReads((list) => [...list, row])} />
                )}
                {shaken && row.fate === "kept" && row.who === "tool" && <p className="lab-kept">{row.why}</p>}
              </div>
            </li>
          );
        })}
        {reads.map((row) => (
          <li key={`read-${row.label}`} data-who="tool" data-fate="read">
            <span className="lab-who">tool</span>
            <div className="lab-body">
              <div className="lab-label">
                <span>
                  read {demo.file} {row.range}
                </span>
                <span className="lab-count">{count(row.before)}</span>
              </div>
              <i className="lab-bar" style={{ width: width(row.before) }} />
              <pre tabIndex={0} aria-label={`Original of ${row.label}`}>
                {row.preview}
                {row.more ? `\n… ${row.more} more lines` : ""}
              </pre>
            </div>
          </li>
        ))}
      </ol>
      <footer role="status">
        {shaken ? <strong>◇ {demo.message}</strong> : "A sample session. Run /shake to see what the model gets instead."}
      </footer>
    </section>
  );
}
