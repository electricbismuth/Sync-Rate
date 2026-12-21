import { useSyncRateStore } from "../syncRateStore";

/** Prefix that lists Feature Trace features for the open project (no network). */
const FEATURE_LIST_PREFIX = "###";

export default function SrSearchBar() {
  const query = useSyncRateStore((s) => s.searchQuery);
  const results = useSyncRateStore((s) => s.searchResults);
  const setSearchQuery = useSyncRateStore((s) => s.setSearchQuery);
  const focusItem = useSyncRateStore((s) => s.focusItem);
  const showSummary = useSyncRateStore((s) => s.showSummary);
  const setSidePaneTab = useSyncRateStore((s) => s.setSidePaneTab);
  const openFeatureCards = useSyncRateStore((s) => s.openFeatureCards);
  const selectTraceItem = useSyncRateStore((s) => s.selectTraceItem);
  const featureTrace = useSyncRateStore((s) => s.featureTrace);
  const graph = useSyncRateStore((s) => s.graph);
  const byId = new Map((graph?.nodes ?? []).map((n) => [n.id, n]));

  const trimmed = query.trim();
  const featureMode = trimmed === FEATURE_LIST_PREFIX || trimmed.startsWith(`${FEATURE_LIST_PREFIX}`);
  const featureFilter = featureMode ? trimmed.slice(FEATURE_LIST_PREFIX.length).trim().toLowerCase() : "";
  const features = featureMode
    ? (featureTrace?.features ?? []).filter((f) => {
        if (!featureFilter) return true;
        return f.name.toLowerCase().includes(featureFilter) || f.summary.toLowerCase().includes(featureFilter);
      })
    : [];

  return (
    <div className="relative">
      <input
        value={query}
        onChange={(e) => setSearchQuery(e.target.value)}
        placeholder="Search the Code Map…"
        className="w-full rounded-lg bg-elevated border border-border-subtle px-3 py-1.5 text-sm"
        data-testid="map-search"
      />
      {featureMode && (
        <div className="absolute z-20 mt-1 w-full max-h-64 overflow-auto rounded-lg glass shadow-xl" data-testid="feature-list">
          {features.length === 0 ? (
            <div className="px-3 py-2 text-xs text-text-muted">
              {featureTrace?.features?.length
                ? "No features match that filter."
                : "No Feature Trace features yet. Run Sync up with Feature Trace."}
            </div>
          ) : (
            features.map((f) => (
              <button
                key={f.id}
                type="button"
                className="w-full text-left px-3 py-2 text-xs hover:bg-elevated"
                data-testid="feature-list-item"
                onClick={() => {
                  openFeatureCards();
                  selectTraceItem(f.id);
                  showSummary(false);
                  setSidePaneTab("details");
                  setSearchQuery("");
                }}
              >
                <span className="text-text-muted mr-2">feature</span>
                <span className="text-text-primary">{f.name}</span>
                {f.summary ? <div className="text-[11px] text-text-muted line-clamp-2 mt-0.5">{f.summary}</div> : null}
              </button>
            ))
          )}
        </div>
      )}
      {!featureMode && query.trim() && results.length > 0 && (
        <div className="absolute z-20 mt-1 w-full max-h-64 overflow-auto rounded-lg glass shadow-xl">
          {results.map((r) => {
            const node = byId.get(r.nodeId);
            return (
              <button
                key={r.nodeId}
                type="button"
                className="w-full text-left px-3 py-2 text-xs hover:bg-elevated"
                onClick={() => {
                  focusItem("code-map", r.nodeId);
                  showSummary(false);
                  setSidePaneTab("details");
                  setSearchQuery("");
                }}
              >
                <span className="text-text-muted mr-2">{node?.type}</span>
                {node?.name ?? r.nodeId}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
