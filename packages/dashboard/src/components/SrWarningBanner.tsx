import type { GraphIssue } from "@sync-rate/schema/graphSchema";

export default function SrWarningBanner({ issues }: { issues: GraphIssue[] }) {
  if (!issues.length) return null;
  const fatals = issues.filter((i) => i.level === "fatal");
  const others = issues.filter((i) => i.level !== "fatal");
  return (
    <div className={`px-4 py-2 text-xs border-b border-border-subtle ${fatals.length ? "bg-red-500/10 text-red-200" : "bg-amber-500/10 text-amber-100"}`}>
      {fatals.length > 0 && <div>Graph load problems: {fatals.map((i) => i.message).join("; ")}</div>}
      {others.length > 0 && <div>Auto-corrections: {others.slice(0, 3).map((i) => i.message).join("; ")}{others.length > 3 ? "…" : ""}</div>}
    </div>
  );
}
