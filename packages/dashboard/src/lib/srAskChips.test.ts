import { describe, expect, it } from "vitest";
import { latestAskQuery, parseAskChips } from "./srAskChips";

describe("ask chips", () => {
  it("parses node, code, and query chips", () => {
    const text = 'See [[query:file:a.ts,fn:a.ts:go:1|Entry]] then [[node:file:a.ts|a.ts]] and [[code:a.ts#3|line 3]].';
    expect(parseAskChips(text).map((c) => c.kind)).toEqual(["query", "node", "code"]);
    expect(latestAskQuery(text)).toEqual({ label: "Entry", nodeIds: ["file:a.ts", "fn:a.ts:go:1"] });
  });

  it("uses the last query chip when several appear", () => {
    const text = "[[query:a|First]] mid [[query:b,c|Second]]";
    expect(latestAskQuery(text)).toEqual({ label: "Second", nodeIds: ["b", "c"] });
  });
});
