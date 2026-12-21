import { describe, expect, it } from "vitest";
import { layoutLineageSpots } from "./srLineageLayout";

describe("layoutLineageSpots alluvial", () => {
  it("stacks multiple function cards on different rows in the same column", () => {
    const ids = ["lineage-fn:a", "lineage-fn:b", "var:1", "var:2"];
    const colOf = () => 0;
    const spots = layoutLineageSpots(ids, colOf, "alluvial", null);
    const ys = ids.map((id) => spots[id].y);
    expect(new Set(ys).size).toBe(4);
    expect(spots["lineage-fn:a"].y).toBeLessThan(spots["var:1"].y);
    expect(spots["lineage-fn:b"].y).toBeLessThan(spots["var:1"].y);
  });
});
