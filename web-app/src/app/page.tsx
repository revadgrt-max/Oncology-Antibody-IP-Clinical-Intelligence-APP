"use client";

import { useEffect, useRef, useState } from "react";
import { AuroraBackground } from "@/components/AuroraBackground";
import { ResultsChart, type ChartSpec } from "@/components/ResultsChart";
import { VoiceOrb } from "@/components/VoiceOrb";
import { isWhitespaceMatrixTable, WhitespaceMatrix } from "@/components/WhitespaceMatrix";
import { useVoiceInput } from "@/hooks/useVoiceInput";

type ToolCall = { name: string; arguments: Record<string, unknown> };
type Table = { columns: string[]; rows: Record<string, unknown>[]; note: string; chart?: ChartSpec } | null;
type AgentResult = {
  narrative: string | null;
  tool_calls: ToolCall[];
  table: Table;
  error: string | null;
};

const EXAMPLE_QUERIES = [
  "Top 10 sponsors for bispecific antibody patent",
  "Sort the ADC patent counts by source country",
  "Compare IP crowding vs clinical progress for HER2",
  "Show me the 2x2 whitespace matrix for prostate cancer",
];

export default function HomePage() {
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<AgentResult | null>(null);
  const [requestError, setRequestError] = useState<string | null>(null);

  const requestIdRef = useRef(0);
  const resultsRef = useRef<HTMLDivElement>(null);

  // Results render below the fold on most screens, so bring them into view when they arrive.
  useEffect(() => {
    // Instant, not smooth: a smooth scroll gets cancelled when the page height changes underneath it.
    if (!loading && (result || requestError)) resultsRef.current?.scrollIntoView({ block: "start" });
  }, [loading, result, requestError]);

  async function submitQuery(q: string) {
    if (!q.trim()) return;
    // Only the newest question may update the page; slower, older answers are ignored.
    const requestId = ++requestIdRef.current;
    const isCurrent = () => requestId === requestIdRef.current;
    setLoading(true);
    setRequestError(null);
    setResult(null);
    try {
      const res = await fetch("/api/query", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: q }),
      });
      const data: AgentResult = await res.json();
      if (!isCurrent()) return;
      if (!res.ok) {
        setRequestError((data as any).error ?? "Something went wrong."); // eslint-disable-line @typescript-eslint/no-explicit-any
        return;
      }
      setResult(data);
    } catch {
      if (isCurrent()) setRequestError("Network error -- please try again.");
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }

  const { listening, level, supported, error: voiceError, toggle } = useVoiceInput((transcript, isFinal) => {
    setQuery(transcript);
    if (isFinal) submitQuery(transcript);
  });

  return (
    <main className="relative min-h-screen px-4 py-10 text-stone-900 sm:px-6">
      <AuroraBackground />

      <div className="mx-auto flex max-w-4xl flex-col gap-7">
        <header className="flex items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-amber-800/80">
              Data Intelligence
            </p>
            <h1 className="bg-gradient-to-r from-amber-900 via-stone-700 to-amber-800 bg-clip-text text-2xl font-semibold text-transparent sm:text-3xl">
              Oncology Antibody IP &amp; Clinical Intelligence
            </h1>
            <p className="mt-1 text-sm text-stone-600">Ask a question in plain English, or use the mic.</p>
          </div>
        </header>

        <div className="flex flex-col items-center gap-4 rounded-3xl border border-black/10 bg-white/60 p-6 shadow-xl shadow-black/5 backdrop-blur-xl sm:p-8">
          <button
            type="button"
            onClick={toggle}
            aria-label={listening ? "Stop voice input" : "Start voice input"}
            className={`relative flex items-center justify-center rounded-full transition ${
              listening ? "shadow-[0_0_60px_-5px_rgba(122,59,18,0.45)]" : "shadow-[0_0_40px_-10px_rgba(107,63,31,0.35)]"
            }`}
          >
            <VoiceOrb listening={listening} level={level} size={132} />
          </button>
          <p className="text-xs font-medium text-stone-600">
            {listening
              ? "Listening... speak your question"
              : supported
                ? "Tap the orb to speak"
                : "Voice input not supported in this browser"}
          </p>
          {voiceError && (
            <p className="max-w-sm text-center text-xs font-medium text-rose-700">{voiceError}</p>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitQuery(query);
            }}
            className="flex w-full gap-2"
          >
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="e.g. Top 10 sponsors for bispecific antibody"
              className="flex-1 rounded-full border border-black/10 bg-white/70 px-4 py-2.5 text-sm text-stone-900 outline-none transition placeholder:text-stone-400 focus:border-amber-700/50 focus:bg-white/90"
            />
            <button
              type="submit"
              disabled={loading || !query.trim()}
              className="rounded-full bg-gradient-to-r from-amber-700 to-amber-900 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-amber-800/20 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:brightness-100"
            >
              {loading ? "Thinking..." : "Ask"}
            </button>
          </form>

          <div className="flex flex-wrap justify-center gap-2">
            {EXAMPLE_QUERIES.map((q) => (
              <button
                key={q}
                onClick={() => {
                  setQuery(q);
                  submitQuery(q);
                }}
                className="rounded-full border border-black/10 bg-white/50 px-3 py-1 text-xs text-stone-600 transition hover:border-amber-700/40 hover:text-stone-900"
              >
                {q}
              </button>
            ))}
          </div>
        </div>

        <div ref={resultsRef} className="scroll-mt-4 empty:hidden">
        {requestError && (
          <div className="animate-fade-in-up rounded-2xl border border-red-400/40 bg-red-50 px-4 py-3 text-sm text-red-700">
            {requestError}
          </div>
        )}

        {loading && (
          <div className="animate-fade-in-up flex items-center gap-3 rounded-2xl border border-black/10 bg-white/50 px-5 py-4 text-sm text-stone-600 backdrop-blur">
            <span className="h-2 w-2 animate-ping rounded-full bg-amber-700" />
            Consulting the data analytics agent...
          </div>
        )}

        {result && (
          <div className="animate-fade-in-up flex flex-col gap-5">
            {result.table && result.table.rows.length > 0 && isWhitespaceMatrixTable(result.table.columns) && (
              <div className="flex flex-col gap-2">
                <WhitespaceMatrix columns={result.table.columns} rows={result.table.rows} />
                <p className="rounded-xl border border-black/10 bg-stone-100 px-4 py-2.5 text-xs text-stone-600">
                  {result.table.note}
                </p>
              </div>
            )}

            {result.table && result.table.rows.length > 0 && !isWhitespaceMatrixTable(result.table.columns) && (
              <ResultsChart columns={result.table.columns} rows={result.table.rows} chart={result.table.chart} />
            )}

            {result.narrative && (
              <div className="rounded-2xl border border-black/10 bg-white/60 p-5 shadow-lg shadow-black/5 backdrop-blur-xl sm:p-6">
                <p className="whitespace-pre-wrap text-sm leading-relaxed text-stone-900">{result.narrative}</p>
                {result.tool_calls.length > 0 && (
                  <p className="mt-3 border-t border-black/10 pt-3 text-[11px] uppercase tracking-wider text-stone-500">
                    Tool call(s): {result.tool_calls.map((tc) => tc.name).join(", ")}
                  </p>
                )}
              </div>
            )}

            {result.table && result.table.rows.length > 0 && !isWhitespaceMatrixTable(result.table.columns) && (
              <div className="overflow-hidden rounded-2xl border border-black/10 bg-white/60 shadow-lg shadow-black/5 backdrop-blur-xl">
                <div className="max-h-[420px] overflow-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="sticky top-0 z-10 bg-stone-100/95 text-stone-600 backdrop-blur">
                      <tr>
                        {result.table.columns.map((col) => (
                          <th
                            key={col}
                            className="whitespace-nowrap px-3.5 py-2.5 text-xs font-semibold uppercase tracking-wide"
                          >
                            {col.replace(/_/g, " ")}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {result.table.rows.map((row, i) => (
                        <tr key={i} className="border-t border-black/5 transition hover:bg-amber-700/[0.06]">
                          {result.table!.columns.map((col) => (
                            <td key={col} className="whitespace-nowrap px-3.5 py-2 text-stone-800">
                              {row[col] === null || row[col] === undefined ? "" : String(row[col])}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="border-t border-black/10 bg-stone-100 px-4 py-2.5 text-xs text-stone-600">
                  {result.table.note}
                </p>
              </div>
            )}
          </div>
        )}
        </div>
      </div>
    </main>
  );
}
