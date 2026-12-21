import { describe, expect, it } from "vitest";
import { chunkForTts } from "./srAgentAudio";
import { chunkForClassicTts } from "./srClassicTts";

describe("chunkForTts", () => {
  it("keeps short text as one chunk", () => {
    expect(chunkForTts("Hello there.")).toEqual(["Hello there."]);
  });

  it("uses a shorter first chunk so playback can start sooner", () => {
    const text = "First sentence here. Second sentence continues with more words. Third sentence finishes the thought cleanly.";
    const chunks = chunkForTts(text, 80, 40);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks[0].length).toBeLessThanOrEqual(50);
  });

  it("splits long text near sentence ends", () => {
    const a = "Alpha sentence one. ";
    const b = "Beta sentence two that continues a bit. ";
    const c = "Gamma wraps it up.";
    const chunks = chunkForClassicTts((a + b + c).repeat(3), 80);
    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) expect(chunk.length).toBeLessThanOrEqual(90);
  });
});
