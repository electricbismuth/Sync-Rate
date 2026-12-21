import { describe, expect, it } from "vitest";
import { pullCompleteSentences, speakableText } from "./srAgentAudio";

describe("speakableText", () => {
  it("turns chips into plain labels for Kokoro", () => {
    expect(speakableText("See [[query:a,b|Entry]] and [[node:file:x|x.ts]] then [[code:x.ts#2|line 2]]."))
      .toBe("See Entry and x.ts then line 2.");
  });
});

describe("pullCompleteSentences", () => {
  it("holds a fragment until a sentence end arrives", () => {
    expect(pullCompleteSentences("Adding a settings page with")).toEqual({
      ready: "",
      held: "Adding a settings page with",
    });
  });

  it("releases complete sentences and keeps the trailing fragment", () => {
    expect(pullCompleteSentences("First change is ready. Still writing the")).toEqual({
      ready: "First change is ready.",
      held: "Still writing the",
    });
  });

  it("releases multiple sentences together", () => {
    expect(pullCompleteSentences("One. Two! Three? And more")).toEqual({
      ready: "One. Two! Three?",
      held: "And more",
    });
  });

  it("does not treat decimals as sentence ends", () => {
    expect(pullCompleteSentences("Version 3.14 looks good so far")).toEqual({
      ready: "",
      held: "Version 3.14 looks good so far",
    });
  });
});
