import { useState, type ReactNode } from "react";
import {
  Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, LabelList,
} from "recharts";
import { Table as TableIcon, BarChart3 } from "lucide-react";
import { LIKERT_COLORS, SERIES_COLORS } from "@/lib/likert";
import { fmtNum } from "@/lib/format";
import { DEFAULT_LIKERT, vi } from "@/i18n/vi";
import { cn } from "./ui";

const tooltipStyle = { borderRadius: 12, border: "1px solid #e2e8f0", fontSize: 13, fontFamily: "inherit" };

/** Khung biểu đồ có nút "Xem dạng bảng" (AC-AN-04) */
export function ChartFrame({ chart, table, height = 280, className }: { chart: ReactNode; table: ReactNode; height?: number; className?: string }) {
  const [asTable, setAsTable] = useState(false);
  return (
    <div className={className}>
      <div className="no-print mb-2 flex justify-end">
        <button onClick={() => setAsTable((v) => !v)} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-brand-700 hover:bg-brand-50">
          {asTable ? <><BarChart3 className="size-3.5" /> Xem biểu đồ</> : <><TableIcon className="size-3.5" /> Xem dạng bảng</>}
        </button>
      </div>
      {asTable ? <div className="overflow-x-auto">{table}</div> : <div style={{ height }} className="w-full">{chart}</div>}
    </div>
  );
}

function SimpleTable({ head, rows }: { head: ReactNode[]; rows: ReactNode[][] }) {
  return (
    <table className="w-full text-left text-sm">
      <thead><tr>{head.map((h, i) => <th key={i} className="border-b border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-muted">{h}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className="border-b border-slate-100 px-3 py-2">{c}</td>)}</tr>)}</tbody>
    </table>
  );
}

export type LikertRow = { name: string; dist: Record<string, number>; mean?: number | null; labels?: string[] | null };

/** Thanh ngang xếp chồng 100% cho câu Likert */
export function LikertStack({ rows }: { rows: LikertRow[] }) {
  const data = rows.map((r) => {
    const total = [1, 2, 3, 4, 5].reduce((s, v) => s + (r.dist[String(v)] ?? 0), 0) || 1;
    const o: Record<string, number | string> = { name: r.name.length > 60 ? r.name.slice(0, 58) + "…" : r.name, full: r.name };
    [1, 2, 3, 4, 5].forEach((v) => { o[`p${v}`] = Math.round(((r.dist[String(v)] ?? 0) / total) * 1000) / 10; });
    return o;
  });
  const labels = rows[0]?.labels?.length === 5 ? rows[0].labels! : DEFAULT_LIKERT;
  return (
    <ChartFrame height={Math.max(140, rows.length * 46 + 60)}
      chart={
        <ResponsiveContainer>
          <BarChart data={data} layout="vertical" margin={{ left: 8, right: 16, top: 4, bottom: 4 }} stackOffset="expand">
            <CartesianGrid horizontal={false} stroke="#f1f5f9" />
            <XAxis type="number" tickFormatter={(v) => `${Math.round(v * 100)}%`} tick={{ fontSize: 12 }} />
            <YAxis type="category" dataKey="name" width={220} tick={{ fontSize: 12 }} />
            <Tooltip contentStyle={tooltipStyle} formatter={(v, n) => [`${fmtNum(Number(v), 1)}%`, labels[Number(String(n).slice(1)) - 1]]} />
            <Legend formatter={(v) => labels[Number(String(v).slice(1)) - 1]} wrapperStyle={{ fontSize: 12 }} />
            {[1, 2, 3, 4, 5].map((v) => <Bar key={v} dataKey={`p${v}`} stackId="a" fill={LIKERT_COLORS[v - 1]} isAnimationActive={false} />)}
          </BarChart>
        </ResponsiveContainer>
      }
      table={<SimpleTable head={["Câu hỏi", ...labels.map((l, i) => `${i + 1}. ${l}`), "TB"]}
        rows={rows.map((r) => [r.name, ...[1, 2, 3, 4, 5].map((v) => r.dist[String(v)] ?? 0), fmtNum(r.mean ?? null)])} />}
    />
  );
}

/** Thanh phân bố một câu Likert (dùng trong thẻ từng câu) */
export function LikertDistBar({ dist, labels }: { dist: Record<string, number>; labels?: string[] | null }) {
  const total = [1, 2, 3, 4, 5].reduce((s, v) => s + (dist[String(v)] ?? 0), 0);
  const L = labels?.length === 5 ? labels : DEFAULT_LIKERT;
  return (
    <div>
      <div className="flex h-7 w-full overflow-hidden rounded-lg" role="img" aria-label={`Phân bố: ${[1, 2, 3, 4, 5].map((v) => `${L[v - 1]} ${dist[String(v)] ?? 0}`).join(", ")}`}>
        {[1, 2, 3, 4, 5].map((v) => {
          const c = dist[String(v)] ?? 0;
          if (!c || !total) return null;
          const pct = (c / total) * 100;
          return <div key={v} title={`${L[v - 1]}: ${c} (${fmtNum(pct, 0)}%)`} style={{ width: `${pct}%`, background: LIKERT_COLORS[v - 1] }}
            className={cn("grid place-items-center text-[11px] font-bold", v === 3 ? "text-slate-700" : "text-white")}>{pct >= 8 ? `${Math.round(pct)}%` : ""}</div>;
        })}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
        {[1, 2, 3, 4, 5].map((v) => (
          <span key={v} className="inline-flex items-center gap-1"><i className="inline-block size-2.5 rounded-sm" style={{ background: LIKERT_COLORS[v - 1] }} />{L[v - 1]}: <b className="text-ink">{dist[String(v)] ?? 0}</b></span>
        ))}
      </div>
    </div>
  );
}

/** Thanh ngang cho câu lựa chọn */
export function ChoiceBars({ items, base }: { items: { label: string; count: number }[]; base: number }) {
  const data = items.map((i) => ({ ...i, pct: base ? Math.round((i.count / base) * 1000) / 10 : 0 }));
  return (
    <ChartFrame height={Math.max(120, data.length * 38 + 20)}
      chart={
        <ResponsiveContainer>
          <BarChart data={data} layout="vertical" margin={{ left: 8, right: 48, top: 4, bottom: 4 }}>
            <XAxis type="number" hide domain={[0, 100]} />
            <YAxis type="category" dataKey="label" width={180} tick={{ fontSize: 12 }} />
            <Tooltip contentStyle={tooltipStyle} formatter={(v, _n, p) => [`${(p.payload as { count: number }).count} lượt (${fmtNum(Number(v), 1)}%)`, "Số lượt"]} />
            <Bar dataKey="pct" fill="#3730a3" radius={[0, 6, 6, 0]} isAnimationActive={false}>
              <LabelList dataKey="pct" position="right" formatter={(v: unknown) => `${fmtNum(Number(v), 0)}%`} style={{ fontSize: 12, fill: "#334155" }} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      }
      table={<SimpleTable head={["Phương án", "Số lượt", "%"]} rows={data.map((d) => [d.label, d.count, `${fmtNum(d.pct, 1)}%`])} />}
    />
  );
}

export type TrendPoint = { label: string; title: string; suppressed: boolean; mean?: number | null; criteria?: Record<string, number> };

/** Xu hướng điểm theo buổi; điểm < k để trống (FR-DB-02) */
export function TrendChart({ points, criteria = [] }: { points: TrendPoint[]; criteria?: string[] }) {
  const data = points.map((p) => {
    const o: Record<string, unknown> = { label: p.label, title: p.title, mean: p.suppressed ? null : p.mean ?? null };
    criteria.forEach((c) => { o[c] = p.suppressed ? null : p.criteria?.[c] ?? null; });
    return o;
  });
  const anySuppressed = points.some((p) => p.suppressed);
  return (
    <div>
      <ChartFrame
        chart={
          <ResponsiveContainer>
            <LineChart data={data} margin={{ left: -16, right: 12, top: 8, bottom: 4 }}>
              <CartesianGrid stroke="#f1f5f9" />
              <XAxis dataKey="label" tick={{ fontSize: 12 }} />
              <YAxis domain={[1, 5]} ticks={[1, 2, 3, 4, 5]} tick={{ fontSize: 12 }} />
              <Tooltip contentStyle={tooltipStyle} labelFormatter={(_l, p) => (p?.[0]?.payload as { title?: string })?.title ?? ""}
                formatter={(v, n) => [v == null ? "Chưa đủ dữ liệu" : fmtNum(Number(v)), n === "mean" ? "Điểm TB chung" : vi.criteria[String(n)] ?? String(n)]} />
              <Legend formatter={(v) => (v === "mean" ? "Điểm TB chung" : vi.criteria[String(v)] ?? v)} wrapperStyle={{ fontSize: 12 }} />
              <Line type="monotone" dataKey="mean" stroke="#1e1b4b" strokeWidth={3} dot={{ r: 4 }} connectNulls={false} isAnimationActive={false} />
              {criteria.map((c, i) => <Line key={c} type="monotone" dataKey={c} stroke={SERIES_COLORS[(i + 1) % SERIES_COLORS.length]} strokeWidth={2} dot={{ r: 3 }} connectNulls={false} isAnimationActive={false} />)}
            </LineChart>
          </ResponsiveContainer>
        }
        table={<SimpleTable head={["Khảo sát", "Điểm TB", ...criteria.map((c) => vi.criteria[c] ?? c)]}
          rows={points.map((p) => [p.title, p.suppressed ? "Chưa đủ dữ liệu" : fmtNum(p.mean ?? null), ...criteria.map((c) => p.suppressed ? "–" : fmtNum(p.criteria?.[c] ?? null))])} />}
      />
      {anySuppressed && <p className="mt-1 text-xs text-muted">Điểm bỏ trống: khảo sát chưa đủ số phản hồi tối thiểu để bảo vệ ẩn danh (chưa đủ dữ liệu).</p>}
    </div>
  );
}

export type CompareGroup = { id: string; label: string; suppressed: boolean; mean?: number | null; n?: number; criteria?: Record<string, number> };

/** So sánh nhóm (chương/lớp/học kỳ); nhóm < k hiển thị "Chưa đủ dữ liệu" */
export function CompareBars({ groups, criterion }: { groups: CompareGroup[]; criterion?: string | null }) {
  const val = (g: CompareGroup) => (g.suppressed ? null : criterion ? g.criteria?.[criterion] ?? null : g.mean ?? null);
  const data = groups.map((g) => ({ label: g.label, value: val(g), suppressed: g.suppressed, n: g.n }));
  return (
    <ChartFrame height={Math.max(160, data.length * 44 + 30)}
      chart={
        <ResponsiveContainer>
          <BarChart data={data} layout="vertical" margin={{ left: 8, right: 110, top: 4, bottom: 4 }}>
            <CartesianGrid horizontal={false} stroke="#f1f5f9" />
            <XAxis type="number" domain={[0, 5]} ticks={[0, 1, 2, 3, 4, 5]} tick={{ fontSize: 12 }} />
            <YAxis type="category" dataKey="label" width={200} tick={{ fontSize: 12 }} />
            <Tooltip contentStyle={tooltipStyle} formatter={(v) => [v == null ? "Chưa đủ dữ liệu" : fmtNum(Number(v)), criterion ? vi.criteria[criterion] : "Điểm TB"]} />
            <Bar dataKey="value" radius={[0, 6, 6, 0]} isAnimationActive={false}>
              {data.map((_d, i) => <Cell key={i} fill={i % 2 ? "#e11d48" : "#3730a3"} />)}
              <LabelList dataKey="value" position="right" content={(p) => {
                const { x = 0, y = 0, width = 0, height = 0, index = 0 } = p as { x?: number; y?: number; width?: number; height?: number; index?: number };
                const d = data[index];
                return <text x={Number(x) + Number(width) + 6} y={Number(y) + Number(height) / 2 + 4} fontSize={12} fill={d.value == null ? "#94a3b8" : "#334155"}>
                  {d.value == null ? "Chưa đủ dữ liệu" : fmtNum(d.value)}</text>;
              }} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      }
      table={<SimpleTable head={["Nhóm", "Số phản hồi", criterion ? vi.criteria[criterion] : "Điểm TB"]}
        rows={data.map((d) => [d.label, d.suppressed ? "dưới ngưỡng" : d.n ?? "", d.value == null ? "Chưa đủ dữ liệu" : fmtNum(d.value)])} />}
    />
  );
}
