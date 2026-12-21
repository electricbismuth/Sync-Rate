import { useEffect, useMemo, useState } from "react";
import type { DataFlowGraph } from "@sync-rate/schema/dataflow";
import { fetchSource } from "./syncRateApi";
import { mergeFunctions, scanFunctions, type ListedFunction } from "./srTrace";
import { useSyncRateStore } from "../syncRateStore";

/** Functions for the files in a feature. Uses the data-flow graph when it has them, and the source files when it does not. */
export function useListedFunctions(files: string[], dataFlow: DataFlowGraph | null): { functions: ListedFunction[]; loading: boolean } {
  const root = useSyncRateStore((s) => s.session?.projectPath ?? "");
  const key = files.join("|");
  const [scanned, setScanned] = useState<ListedFunction[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!root || !key) {
      setScanned([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    void Promise.all(
      key.split("|").map((file) =>
        fetchSource(root, file)
          .then((res) => scanFunctions(file, res.text))
          .catch(() => [] as ListedFunction[]),
      ),
    )
      .then((groups) => {
        if (!cancelled) setScanned(groups.flat());
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [root, key]);

  const functions = useMemo(() => mergeFunctions(key ? key.split("|") : [], scanned, dataFlow), [key, scanned, dataFlow]);
  return { functions, loading };
}
