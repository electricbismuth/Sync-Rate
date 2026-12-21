import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { indexDataFlow, lineageOf, validateDataFlowGraph } from "@sync-rate/schema/dataflow";
import { validateGraph } from "@sync-rate/schema/graphSchema";
import { describe, expect, it } from "vitest";
import { buildStaticCodeMap } from "./static-code-map.js";
import { buildSymbolGraph, scanSource } from "./symbols.js";

const sample = `
export class Cart {
  total = 0;
  add(price: number) {
    const next = price;
    this.total = next;
    return this.total;
  }
}

export function checkout(cart: Cart) {
  const due = cart.total;
  return due;
}
`;

describe("symbol scan", () => {
  it("maps classes, functions, and variables and walks lineage back to the parameter", () => {
    const scan = scanSource("shop.ts", sample);
    expect(scan.classes.map((c) => c.name)).toEqual(["Cart"]);
    expect(scan.classes[0]?.fields.map((f) => f.name)).toContain("total");
    expect(scan.functions.map((f) => f.name).sort()).toEqual(["add", "checkout"]);

    const built = buildSymbolGraph([{ filePath: "shop.ts", text: sample }]);
    const kinds = built.nodes.map((n) => n.type);
    expect(kinds).toContain("class");
    expect(kinds).toContain("function");
    expect(kinds).toContain("variable");
    expect(built.edges.some((e) => e.type === "contains")).toBe(true);
    expect(built.edges.some((e) => e.type === "calls" || e.type === "writes_to")).toBe(true);

    const validated = validateDataFlowGraph(built.dataFlow);
    expect(validated.fatal).toBeUndefined();
    expect(validated.graph?.functions.length).toBe(2);
    const index = indexDataFlow(validated.graph!);
    const add = [...index.fnsById.values()].find((fn) => fn.name === "add");
    expect(add?.returnVarId).toBeTruthy();
    const lineage = lineageOf(index, add!.returnVarId!);
    const names = lineage.variableIds.map((id) => index.varsById.get(id)?.name);
    expect(names).toContain("(return)");
    expect(names).toContain("total");
    expect(names).toContain("next");
    expect(names).toContain("price");
  });

  it("reads python, kotlin, java, csharp, c, go, rust, and lua declarations", () => {
    const py = scanSource("cart.py", "class Cart:\n    def add(self, price):\n        total = price\n        return total\n");
    expect(py.classes.map((c) => c.name)).toEqual(["Cart"]);
    expect(py.functions.map((f) => f.name)).toEqual(["add"]);
    expect(py.functions[0]?.params.map((p) => p.name)).toEqual(["price"]);
    expect(py.functions[0]?.locals.map((v) => v.name)).toContain("total");

    const kt = scanSource("Cart.kt", "class Cart {\n    fun add(price: Int): Int {\n        val total = price\n        return total\n    }\n}\n");
    expect(kt.classes.map((c) => c.name)).toEqual(["Cart"]);
    expect(kt.functions.map((f) => f.name)).toContain("add");

    const java = scanSource("Cart.java", "public class Cart {\n    public int add(int price) {\n        int total = price;\n        return total;\n    }\n}\n");
    expect(java.classes.map((c) => c.name)).toEqual(["Cart"]);
    expect(java.functions.map((f) => f.name)).toContain("add");

    const cs = scanSource("Cart.cs", "public class Cart {\n    public int Add(int price) {\n        var total = price;\n        return total;\n    }\n}\n");
    expect(cs.classes.map((c) => c.name)).toEqual(["Cart"]);
    expect(cs.functions.map((f) => f.name)).toContain("Add");

    const c = scanSource("cart.c", "typedef struct Cart {\n    int total;\n} Cart;\nint add(int price) {\n    int total = price;\n    return total;\n}\n");
    expect(c.classes.map((cls) => cls.name)).toContain("Cart");
    expect(c.functions.map((f) => f.name)).toContain("add");

    const go = scanSource("cart.go", "type Cart struct {\n    Total int\n}\nfunc (c *Cart) Add(price int) int {\n    next := price\n    return next\n}\n");
    expect(go.classes.map((cls) => cls.name)).toEqual(["Cart"]);
    expect(go.functions.map((f) => `${f.ownerClass ?? ""}.${f.name}`)).toContain("Cart.Add");

    const rs = scanSource("cart.rs", "struct Cart { total: i32 }\nimpl Cart {\n    fn add(&self, price: i32) -> i32 {\n        let next = price;\n        next\n    }\n}\n");
    expect(rs.classes.map((cls) => cls.name)).toEqual(expect.arrayContaining(["Cart"]));
    expect(rs.functions.map((f) => f.name)).toContain("add");

    const lua = scanSource(
      "cart.lua",
      [
        "local Cart = {}",
        "function Cart:add(price)",
        "  local next = self.total + price",
        "  self.total = next",
        "  return self.total",
        "end",
        "local function checkout(cart)",
        "  local due = cart.total",
        "  return due",
        "end",
      ].join("\n"),
    );
    expect(lua.classes.map((cls) => cls.name)).toEqual(expect.arrayContaining(["Cart"]));
    expect(lua.functions.map((f) => f.name).sort()).toEqual(["add", "checkout"]);
    expect(lua.functions.find((f) => f.name === "add")?.ownerClass).toBe("Cart");
    expect(lua.functions.find((f) => f.name === "add")?.params.map((p) => p.name)).toEqual(["price"]);
    expect(lua.functions.find((f) => f.name === "add")?.locals.map((v) => v.name)).toContain("next");
    expect(lua.functions.find((f) => f.name === "checkout")?.params.map((p) => p.name)).toEqual(["cart"]);
  });

  it("puts symbols on the code map for a project folder", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "sync-rate-map-"));
    fs.writeFileSync(path.join(root, "shop.ts"), sample);
    const { graph, dataFlow } = buildStaticCodeMap(root, "shop");
    const checked = validateGraph(graph);
    expect(checked.success).toBe(true);
    expect(checked.data?.nodes.some((n) => n.type === "class" && n.name === "Cart")).toBe(true);
    expect(checked.data?.nodes.some((n) => n.type === "function" && n.name === "Cart.add")).toBe(true);
    expect(checked.data?.nodes.some((n) => n.type === "variable" && n.name === "price")).toBe(true);
    expect(checked.data?.edges.some((e) => e.type === "contains" && e.target.includes("Cart.add"))).toBe(true);
    expect(dataFlow.functions.length).toBeGreaterThan(0);
  });

  it("traces win and lose back through decisions, object properties, and method calls", () => {
    const gameJs = `
const STARTING_LIVES = 3;
export function createGame(canvas) {
  const game = {
    state: "title",
    lives: STARTING_LIVES,
    bricks: [],
    endGame,
  };
  function endGame(nextState) {
    game.state = nextState;
  }
  return game;
}
`;
    const collisionJs = `
export function loseLife(game) {
  game.lives -= 1;
  if (game.lives <= 0) {
    game.endGame("gameOver");
    return;
  }
}

const BRICKS_TO_WIN = 10;

export function checkWin(game) {
  const destroyed = game.bricks.filter((brick) => !brick.alive).length;
  if (destroyed >= BRICKS_TO_WIN) {
    game.endGame("won");
  }
}
`;
    const built = buildSymbolGraph([
      { filePath: "game.js", text: gameJs },
      { filePath: "collision.js", text: collisionJs },
    ]);
    const validated = validateDataFlowGraph(built.dataFlow);
    expect(validated.fatal).toBeUndefined();
    const index = indexDataFlow(validated.graph!);

    const checkWin = [...index.fnsById.values()].find((fn) => fn.name === "checkWin");
    expect(checkWin?.calls.some((c) => c.callee === "game.endGame" && c.targetId && c.args?.[0] === '"won"')).toBe(true);

    const state = [...index.varsById.values()].find((v) => v.name === "state" && v.kind === "field");
    expect(state).toBeTruthy();
    const names = lineageOf(index, state!.id).variableIds.map((id) => index.varsById.get(id)?.name);
    expect(names).toContain("nextState");
    expect(names).toContain('"won"');
    expect(names).toContain('"gameOver"');
    expect(names).toContain("destroyed");
    expect(names).toContain("BRICKS_TO_WIN");
    expect(names).toContain("lives");

    const withoutDecisions = lineageOf(index, state!.id, { includeDecisions: false }).variableIds.map((id) => index.varsById.get(id)?.name);
    expect(withoutDecisions).toContain('"won"');
    expect(withoutDecisions).not.toContain("BRICKS_TO_WIN");
  });
});
