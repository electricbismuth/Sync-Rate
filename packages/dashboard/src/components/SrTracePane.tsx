import { useSyncRateStore } from "../syncRateStore";
import { codeNodeAt } from "../lib/srPaneTarget";
import SrFeaturePane from "./SrFeaturePane";
import SrNodeInfo from "./SrNodeInfo";

/** Feature Trace side pane: the clicked item, then the function (or file) its code lives in. */
export default function SrTracePane() {
  const doc = useSyncRateStore((s) => s.featureTrace);
  const graph = useSyncRateStore((s) => s.graph);
  const selectedId = useSyncRateStore((s) => s.selectedTraceItemId);
  const tp = doc?.touchpoints.find((t) => t.id === selectedId);
  const step = tp ? undefined : doc?.steps.find((s) => s.id === selectedId);
  const where = tp ? tp.evidence[0] : step ? { file: step.file, line: step.line } : undefined;
  const code = where ? codeNodeAt(graph, where.file, where.line) : null;

  return (
    <div className="h-full overflow-auto" data-testid="trace-pane">
      <SrFeaturePane />
      {code && (
        <div className="border-t border-border-subtle p-4" data-testid="trace-pane-code">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-text-muted mb-2">
            {code.type === "file" ? "File" : `In ${code.type}`}
          </div>
          <SrNodeInfo nodeId={code.id} embedded />
        </div>
      )}
    </div>
  );
}
