import { useEffect, useState, type ReactNode } from "react";
import { CHANGE_VIEWS, NEEDS_BUILD, type ChangeRecord, type ChangeView } from "@sync-rate/schema/changes";
import { buildCode, proposeBuild, stopBuildTask } from "../lib/syncRateApi";
import { OP_TEXT, OP_TEXT_CLASS } from "../lib/srMarks";
import { NEW_PROJECT_BUILD_PLACEHOLDER } from "../lib/srNewProject";
import { resolveTrackedChanges, useSyncRateStore } from "../syncRateStore";
import { btn, btnAccent } from "./SrTraceBits";

export const VIEW_LABEL: Record<ChangeView, string> = {
  "code-map": "Code Map",
  flows: "Flows",
  architecture: "Architecture",
  "feature-trace": "Feature Trace",
  ui: "UI",
};

type PlanMode = "plan" | "quick";
const PLAN_MODE_KEY = "sync-rate.buildPlanMode";

function readPlanMode(): PlanMode {
  try {
    return localStorage.getItem(PLAN_MODE_KEY) === "quick" ? "quick" : "plan";
  } catch {
    return "plan";
  }
}

function writePlanMode(mode: PlanMode): void {
  try {
    localStorage.setItem(PLAN_MODE_KEY, mode);
  } catch {
    /* ignore */
  }
}

function ChangeRow({ change, actions }: { change: ChangeRecord; actions: ReactNode }) {
  const focusItem = useSyncRateStore((s) => s.focusItem);
  return (
    <li className="rounded-lg border border-border-subtle bg-surface px-3 py-2 space-y-1" data-testid="build-change">
      <div className="flex items-center gap-2">
        <span className={`text-[10px] font-semibold uppercase ${OP_TEXT_CLASS[change.op]}`}>{OP_TEXT[change.op]}</span>
        <span className="text-[10px] text-text-muted">{VIEW_LABEL[change.view]}{change.itemKind && change.itemKind !== "node" ? ` · ${change.itemKind}` : ""}</span>
        <button type="button" className="text-xs font-medium truncate flex-1 text-left hover:text-accent" onClick={() => focusItem(change.view, change.nodeId)} title="Show it on the map">
          {change.label}
        </button>
        {actions}
      </div>
      {change.note && <p className="text-[11px] text-text-secondary">{change.note}</p>}
      {change.op === "modify" && change.field && (
        <p className="text-[10px] text-text-muted truncate">
          {change.field}: <span className="line-through">{JSON.stringify(change.before ?? "")}</span> → <span className="text-text-secondary">{JSON.stringify(change.after ?? "")}</span>
        </p>
      )}
      <p className="text-[10px] text-text-muted">{change.source === "user" ? "Your edit" : "Agent"} · {new Date(change.updatedAt).toLocaleString()}</p>
    </li>
  );
}

/** Build mode: ask the agent to change the maps, review the proposal, then build the code. */
export default function SrBuildPanel() {
  const session = useSyncRateStore((s) => s.session);
  const doc = useSyncRateStore((s) => s.changes);
  const task = useSyncRateStore((s) => s.buildTask);
  const setBuildTask = useSyncRateStore((s) => s.setBuildTask);
  const setWalkthrough = useSyncRateStore((s) => s.setWalkthrough);
  const focusItem = useSyncRateStore((s) => s.focusItem);
  const setError = useSyncRateStore((s) => s.setError);
  const setBuildAfterPropose = useSyncRateStore((s) => s.setBuildAfterPropose);
  const buildSeed = useSyncRateStore((s) => s.buildSeed);
  const [request, setRequest] = useState("");
  const [guide, setGuide] = useState<string | null>(null);
  const [views, setViews] = useState<ChangeView[]>([...CHANGE_VIEWS]);
  const [fullAccess, setFullAccess] = useState(false);
  const [planMode, setPlanMode] = useState<PlanMode>(() => readPlanMode());

  useEffect(() => {
    if (!buildSeed) return;
    setRequest(buildSeed.text);
    setGuide(buildSeed.guide ?? null);
  }, [buildSeed]);

  const running = task?.status === "running";
  const proposed = doc.changes.filter((c) => c.status === "proposed");
  const waiting = doc.changes.filter((c) => NEEDS_BUILD.has(c.status));
  const built = doc.changes.filter((c) => c.status === "built");
  const batch = proposed[0]?.batchId ? doc.batches.find((b) => b.id === proposed[0].batchId) : undefined;

  const choosePlanMode = (mode: PlanMode) => {
    setPlanMode(mode);
    writePlanMode(mode);
  };

  const propose = async (andBuild = false) => {
    if (!session || !request.trim()) return;
    try {
      setBuildAfterPropose(andBuild);
      setBuildTask(
        await proposeBuild({ path: session.projectPath, request: request.trim(), views, planMode }),
      );
    } catch (err) {
      setBuildAfterPropose(false);
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const build = async (ids?: string[]) => {
    if (!session) return;
    try {
      setBuildTask(await buildCode({ path: session.projectPath, ids, access: fullAccess ? "full" : "write" }));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const walk = () => {
    if (!proposed.length) return;
    setWalkthrough({ ids: proposed.map((c) => c.id), index: 0 });
    focusItem(proposed[0].view, proposed[0].nodeId);
  };

  return (
    <div className="h-full w-full overflow-auto p-4 space-y-5" data-testid="build-panel">
      <section className="space-y-2">
        <h2 className="font-heading text-lg font-semibold">Build mode</h2>
        <p className="text-xs text-text-secondary">
          {guide ??
            "Describe a change. The agent first marks it up on the maps (green is added, red is removed, orange is changed). Accept or reject each one, then press Build code to have the agent update the source."}
        </p>
        <textarea
          value={request}
          onChange={(e) => setRequest(e.target.value)}
          rows={guide ? 5 : 3}
          placeholder={guide ? NEW_PROJECT_BUILD_PLACEHOLDER : "For example: add a settings page with a dark mode switch"}
          className="w-full rounded-lg border border-border-subtle bg-elevated px-3 py-2 text-sm"
          data-testid="build-request"
        />
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-text-secondary">
          <span>Maps the agent may change:</span>
          {CHANGE_VIEWS.map((v) => (
            <label key={v} className="flex items-center gap-1">
              <input
                type="checkbox"
                checked={views.includes(v)}
                onChange={() => setViews((cur) => (cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v]))}
              />
              {VIEW_LABEL[v]}
            </label>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2" data-testid="build-plan-mode">
          <span className="text-[11px] text-text-secondary">Agent response:</span>
          {([
            { id: "plan" as const, label: "Plan", title: "Deeper multi-map blueprint before code" },
            { id: "quick" as const, label: "Quick", title: "Smaller focused proposal, faster reply" },
          ]).map((opt) => (
            <button
              key={opt.id}
              type="button"
              title={opt.title}
              aria-pressed={planMode === opt.id}
              data-testid={`build-plan-mode-${opt.id}`}
              className={`sr-btn rounded-lg px-2.5 py-1 text-xs ${
                planMode === opt.id
                  ? "sr-choice-on sr-btn-accent border-accent bg-accent/20 text-accent ring-2 ring-accent/40"
                  : "border border-border-subtle text-text-secondary"
              }`}
              onClick={() => choosePlanMode(opt.id)}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={btnAccent} disabled={running || !request.trim() || !views.length} onClick={() => void propose(false)} data-testid="build-propose">
            Propose changes
          </button>
          <button
            type="button"
            className={btnAccent}
            disabled={running || !request.trim() || !views.length}
            onClick={() => void propose(true)}
            data-testid="build-think-build"
            title="The agent plans the map changes, accepts them, then updates the code right away"
          >
            Think and build
          </button>
          {running && task && (
            <>
              <span className="text-[11px] text-text-muted animate-pulse">
                {task.kind === "propose"
                  ? planMode === "quick"
                    ? "The agent is drafting a quick proposal…"
                    : "The agent is planning…"
                  : "The agent is updating the code…"}
              </span>
              <button type="button" className={btn} onClick={() => { setBuildAfterPropose(false); void stopBuildTask(task.id).then(setBuildTask); }}>Stop</button>
            </>
          )}
        </div>
        {task && (task.text || task.error || task.message) && (
          <div className="rounded-lg border border-border-subtle bg-elevated/40 p-2 text-[11px] space-y-1 max-h-48 overflow-auto">
            {task.message && <p className="text-text-primary">{task.message}</p>}
            {task.error && <p className="text-rose-300">{task.error}</p>}
            {task.text && <p className="whitespace-pre-wrap text-text-secondary">{task.text.slice(-3000)}</p>}
            {task.log.length > 0 && <p className="font-mono text-text-muted">{task.log[task.log.length - 1]}</p>}
          </div>
        )}
      </section>

      <section className="space-y-2">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold flex-1">Proposed ({proposed.length})</h3>
          <button type="button" className={btn} disabled={!proposed.length} onClick={walk} data-testid="build-walkthrough">Walkthrough</button>
          <button type="button" className={btnAccent} disabled={!proposed.length} onClick={() => void resolveTrackedChanges(proposed.map((c) => c.id), "accept")}>Accept all</button>
          <button type="button" className={btn} disabled={!proposed.length} onClick={() => void resolveTrackedChanges(proposed.map((c) => c.id), "reject")}>Reject all</button>
        </div>
        {batch && (
          <p className="text-[11px] text-text-secondary">
            <span className="text-text-muted">Request:</span> {batch.request}
            {batch.summary ? <><br /><span className="text-text-muted">Plan:</span> {batch.summary}</> : null}
          </p>
        )}
        {proposed.length === 0 ? (
          <p className="text-[11px] text-text-muted">Nothing proposed right now.</p>
        ) : (
          <ul className="space-y-1.5">
            {proposed.map((c) => (
              <ChangeRow
                key={c.id}
                change={c}
                actions={
                  <>
                    <button type="button" className={btnAccent} onClick={() => void resolveTrackedChanges([c.id], "accept")}>Accept</button>
                    <button type="button" className={btn} onClick={() => void resolveTrackedChanges([c.id], "reject")}>Reject</button>
                  </>
                }
              />
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-2">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold flex-1">Waiting for build ({waiting.length})</h3>
          <label className="flex items-center gap-1 text-[11px] text-text-secondary" title="Let the agent run commands such as installs and tests">
            <input type="checkbox" checked={fullAccess} onChange={(e) => setFullAccess(e.target.checked)} /> Full access
          </label>
          <button type="button" className={btnAccent} disabled={running || !waiting.length} onClick={() => void build()} data-testid="build-code">Build code</button>
        </div>
        {waiting.length === 0 ? (
          <p className="text-[11px] text-text-muted">Your saved edits and accepted changes appear here until the code is built.</p>
        ) : (
          <ul className="space-y-1.5">
            {waiting.map((c) => (
              <ChangeRow
                key={c.id}
                change={c}
                actions={
                  <>
                    <button type="button" className={btn} disabled={running} onClick={() => void build([c.id])}>Build</button>
                    <button type="button" className={btn} onClick={() => void resolveTrackedChanges([c.id], "discard")} title="Undo this change on the map">Discard</button>
                  </>
                }
              />
            ))}
          </ul>
        )}
      </section>

      {built.length > 0 && (
        <section className="space-y-2">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold flex-1">Built ({built.length})</h3>
            <button type="button" className={btn} onClick={() => void resolveTrackedChanges(built.map((c) => c.id), "clear")}>Clear history</button>
          </div>
          <ul className="space-y-1.5 opacity-80">
            {built.slice(-30).reverse().map((c) => <ChangeRow key={c.id} change={c} actions={null} />)}
          </ul>
        </section>
      )}
    </div>
  );
}
