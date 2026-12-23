"use client";

import { Bar, BarChart, CartesianGrid, Cell, LabelList, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

type Row = Record<string, unknown>;

// Sent by the backend when the table rows themselves aren't a chartable aggregate (patent lists).
export type ChartSpec = { label: string; value: string; rows: Row[] };

const MAX_BARS = 12;

// compare_target_ip_vs_clinical returns one wide row per target; each metric becomes a bar.
const COMPARISON_METRICS: [string, string][] = [
  ["patent_count", "Patents"],
  ["trial_count", "Trials"],
  ["approved_trials", "Approved"],
  ["positive_trials", "Positive"],
  ["negative_trials", "Negative"],
  ["terminated_trials", "Terminated"],
  ["ongoing_or_pending_trials", "Ongoing / pending"],
];

const TOOLTIP_STYLE = {
  background: "rgba(255,255,255,0.97)",
  border: "1px solid rgba(59,36,22,0.12)",
  borderRadius: 10,
  fontSize: 12,
};

function ComparisonChart({ rows }: { rows: Row[] }) {
  const targets = [...new Set(rows.map((r) => String(r.target_harmonized ?? "")))];
  const data = COMPARISON_METRICS.map(([col, label]) => ({
    name: label,
    ...Object.fromEntries(rows.map((r) => [`t${targets.indexOf(String(r.target_harmonized ?? ""))}`, Number(r[col]) || 0])),
  }));
  return (
    <div className="rounded-2xl border border-black/10 bg-white/60 p-4 shadow-lg shadow-black/5 backdrop-blur-xl sm:p-5">
      <p className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-amber-800/70">
        IP vs clinical activity: {targets.join(" vs ")}
      </p>
      <ResponsiveContainer width="100%" height={300}>
        <BarChart data={data} margin={{ top: 20, right: 12, left: 4, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(59,36,22,0.1)" vertical={false} />
          <XAxis dataKey="name" tick={{ fill: "#57534e", fontSize: 11 }} angle={-25} textAnchor="end" interval={0} height={60} />
          <YAxis tick={{ fill: "#57534e", fontSize: 11 }} width={44} allowDecimals={false} />
          <Tooltip cursor={{ fill: "rgba(59,36,22,0.05)" }} contentStyle={TOOLTIP_STYLE} labelStyle={{ color: "#292524" }} />
          {targets.length > 1 && <Legend verticalAlign="top" wrapperStyle={{ fontSize: 12 }} />}
          {targets.map((t, i) => (
            <Bar key={t} dataKey={`t${i}`} name={t} fill={PALETTE[i % PALETTE.length]} radius={[6, 6, 0, 0]} maxBarSize={48} isAnimationActive={false}>
              <LabelList dataKey={`t${i}`} position="top" fill="#57534e" fontSize={11} />
            </Bar>
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

const PALETTE = ["#38bdf8", "#818cf8", "#f472b6", "#34d399", "#fbbf24", "#fb7185", "#a78bfa", "#22d3ee", "#4ade80", "#facc15"];

function isNumericColumn(rows: Row[], col: string): boolean {
  let sawValue = false;
  for (const r of rows) {
    const v = r[col];
    if (v === null || v === undefined || v === "") continue;
    if (typeof v === "number") {
      sawValue = true;
      continue;
    }
    if (typeof v === "boolean" || Array.isArray(v) || (typeof v === "object" && v !== null)) return false;
    if (Number.isNaN(Number(v))) return false;
    sawValue = true;
  }
  return sawValue;
}

// Only chart columns that look like an aggregated metric (a count/score/performance value) --
// NOT arbitrary numeric fields like filing_year that happen to be numbers but aren't a quantity
// worth graphing. This keeps the chart limited to meaningful aggregate views (top sponsors,
// group breakdowns, whitespace scores) and skips it for raw per-record listings.
const CHARTABLE_VALUE_PATTERN = /count|patent(s)?_grounded|n_trials|clinical_performance|epitope_crowding|_score$/i;

// Known sponsor names shortened to their common brand name for chart axis labels only
// (the full legal name still appears in the table and narrative text).
const SPONSOR_ALIASES: [RegExp, string][] = [[/hoffmann-la roche/i, "Roche"]];

function shortenSponsorName(name: string): string {
  for (const [pattern, alias] of SPONSOR_ALIASES) {
    if (pattern.test(name)) return alias;
  }
  return name;
}

function pickChartColumns(columns: string[], rows: Row[]): { label: string; value: string } | null {
  if (rows.length < 2) return null; // nothing meaningful to compare with a single row
  const numericCols = columns.filter((c) => isNumericColumn(rows, c));
  const preferredValue = numericCols.find((c) => CHARTABLE_VALUE_PATTERN.test(c));
  if (!preferredValue) return null;
  const labelCol =
    columns.find((c) => c !== preferredValue && typeof rows[0][c] === "string") ??
    columns.find((c) => c !== preferredValue) ??
    columns[0];
  return { label: labelCol, value: preferredValue };
}

export function ResultsChart({ columns, rows, chart }: { columns: string[]; rows: Row[]; chart?: ChartSpec }) {
  if (columns.includes("patent_count") && columns.includes("trial_count")) return <ComparisonChart rows={rows} />;

  const picked = chart ?? pickChartColumns(columns, rows);
  if (!picked) return null;

  // Years read left to right and are never cut; everything else keeps its ranking and shows the top bars.
  const isYear = /year/i.test(picked.label);
  const all = (chart?.rows ?? rows)
    .filter((r) => !isYear || (r[picked.label] !== null && r[picked.label] !== undefined))
    .map((r) => ({ name: String(r[picked.label] ?? "Not specified"), value: Number(r[picked.value]) || 0 }));
  const data = isYear ? all.sort((x, y) => Number(x.name) - Number(y.name)) : all.slice(0, MAX_BARS);
  if (data.every((d) => d.value === 0)) return null;

  return (
    <div className="rounded-2xl border border-black/10 bg-white/60 p-4 shadow-lg shadow-black/5 backdrop-blur-xl sm:p-5">
      <p className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-amber-800/70">
        {picked.value.replace(/_/g, " ")} by {picked.label.replace(/_/g, " ")}
        {data.length < all.length && ` (top ${data.length} of ${all.length})`}
      </p>
      <ResponsiveContainer width="100%" height={280}>
        <BarChart data={data} margin={{ top: 4, right: 12, left: 20, bottom: 8 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(59,36,22,0.1)" vertical={false} />
          <XAxis
            dataKey="name"
            tick={{ fill: "#57534e", fontSize: 11 }}
            tickFormatter={(value: string) => {
              const short = shortenSponsorName(value);
              return short.length > 16 ? `${short.slice(0, 15)}\u2026` : short;
            }}
            angle={-35}
            textAnchor="end"
            interval={0}
            height={70}
          />
          <YAxis tick={{ fill: "#57534e", fontSize: 11 }} width={40} allowDecimals={false} />
          <Tooltip
            cursor={{ fill: "rgba(59,36,22,0.05)" }}
            contentStyle={{
              background: "rgba(255,255,255,0.97)",
              border: "1px solid rgba(59,36,22,0.12)",
              borderRadius: 10,
              fontSize: 12,
            }}
            labelStyle={{ color: "#292524" }}
            itemStyle={{ color: "#92400e" }}
          />
          <Bar dataKey="value" radius={[6, 6, 0, 0]} maxBarSize={48} isAnimationActive={false}>
            {data.map((_, i) => (
              <Cell key={i} fill={PALETTE[i % PALETTE.length]} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
