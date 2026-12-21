import { useSyncRateStore } from "../syncRateStore";

/** Project Summary: what the project is, and what each map has found so far. */
export default function SrProjectOverview() {
  const graph = useSyncRateStore((s) => s.graph);
  const domainGraph = useSyncRateStore((s) => s.domainGraph);
  const featureTrace = useSyncRateStore((s) => s.featureTrace);
  const architecture = useSyncRateStore((s) => s.architecture);
  const uiCanvas = useSyncRateStore((s) => s.uiCanvas);
  const agentTour = useSyncRateStore((s) => s.agentTour);
  const changes = useSyncRateStore((s) => s.changes.changes);
  const session = useSyncRateStore((s) => s.session);
  const paneSummary = useSyncRateStore((s) => s.paneSummary);
  const showSummary = useSyncRateStore((s) => s.showSummary);
  if (!graph) return null;
  const count = (type: string) => graph.nodes.filter((n) => n.type === type).length;
  const domainCount = (type: string) => domainGraph?.nodes.filter((n) => n.type === type).length ?? 0;
  const pending = changes.filter((c) => c.status !== "built").length;
  const maps: Array<{ name: string; value: string }> = [
    { name: "Code Map", value: `${count("file")} files, ${count("class")} classes, ${count("function")} functions, ${count("variable")} variables` },
    { name: "Flows", value: domainGraph ? `${domainCount("domain")} areas, ${domainCount("flow")} flows, ${domainCount("step")} steps` : "not made yet" },
    { name: "Feature Trace", value: featureTrace ? `${featureTrace.features.length} features, ${featureTrace.touchpoints.length} touchpoints` : "not made yet" },
    { name: "Architecture", value: architecture ? `${architecture.containers.length} programs, ${architecture.connections.length} connections` : "not made yet" },
    { name: "UI", value: uiCanvas ? (uiCanvas.hasGui ? `${uiCanvas.pages.length} pages` : "no screens found") : "not made yet" },
    { name: "Guided tour", value: agentTour.length ? `${agentTour.length} steps written by the agent` : "built-in tour" },
  ];

  return (
    <div className="p-4 space-y-4 text-sm overflow-auto h-full" data-testid="project-summary">
      <div className="flex items-start gap-2">
        <div className="flex-1 min-w-0">
          <div className="text-[10px] uppercase tracking-wide text-text-muted">Project summary</div>
          <h2 className="font-heading text-lg font-semibold break-words">{graph.project.name}</h2>
        </div>
        {paneSummary && (
          <button type="button" className="text-xs text-text-secondary hover:text-text-primary" onClick={() => showSummary(false)}>Close</button>
        )}
      </div>
      {(architecture?.summary || graph.project.description) && (
        <p className="text-text-secondary text-xs leading-relaxed">{architecture?.summary || graph.project.description}</p>
      )}
      <div>
        <h3 className="text-xs font-semibold text-text-muted mb-1">Maps</h3>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
          {maps.map((m) => (
            <div key={m.name} className="contents">
              <dt className="text-text-muted">{m.name}</dt>
              <dd className="text-text-secondary">{m.value}</dd>
            </div>
          ))}
        </dl>
      </div>
      {featureTrace && featureTrace.features.length > 0 && (
        <div>
          <h3 className="text-xs font-semibold text-text-muted mb-1">What a person can do</h3>
          <ul className="list-disc list-inside text-xs text-text-secondary space-y-0.5">
            {featureTrace.features.slice(0, 12).map((f) => <li key={f.id}>{f.name}</li>)}
          </ul>
        </div>
      )}
      <div>
        <h3 className="text-xs font-semibold text-text-muted mb-1">Details</h3>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs text-text-muted">
          <dt>Folder</dt><dd className="font-mono break-all text-text-secondary">{session?.projectPath}</dd>
          <dt>Languages</dt><dd className="text-text-secondary">{graph.project.languages.join(", ") || "unknown"}</dd>
          <dt>Layers</dt><dd className="text-text-secondary">{graph.layers.map((l) => l.name).join(", ") || "none"}</dd>
          <dt>Changes</dt><dd className="text-text-secondary">{pending ? `${pending} waiting` : "none waiting"}</dd>
          <dt>Scanned</dt><dd className="text-text-secondary">{graph.project.analyzedAt ? new Date(graph.project.analyzedAt).toLocaleString() : "unknown"}</dd>
        </dl>
      </div>
    </div>
  );
}
