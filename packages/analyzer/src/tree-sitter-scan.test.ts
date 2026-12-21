import { describe, expect, it } from "vitest";
import { buildStaticCodeMap, createScanner } from "./static-code-map.js";
import { scanSourceTreeSitter } from "./tree-sitter-scan.js";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

describe("tree-sitter scan", () => {
  it("reads js/ts/python/java/csharp/go/rust/ruby declarations", () => {
    const ts = scanSourceTreeSitter(
      "shop.ts",
      `export class Cart {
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
`,
    );
    expect(ts?.classes.map((c) => c.name)).toEqual(["Cart"]);
    expect(ts?.classes[0]?.fields.map((f) => f.name)).toContain("total");
    expect(ts?.functions.map((f) => f.name).sort()).toEqual(["add", "checkout"]);
    expect(ts?.functions.find((f) => f.name === "add")?.params.map((p) => p.name)).toEqual(["price"]);
    expect(ts?.functions.find((f) => f.name === "add")?.locals.map((v) => v.name)).toContain("next");

    const py = scanSourceTreeSitter(
      "cart.py",
      "class Cart:\n    def add(self, price):\n        total = price\n        return total\n",
    );
    expect(py?.classes.map((c) => c.name)).toEqual(["Cart"]);
    expect(py?.functions.map((f) => f.name)).toEqual(["add"]);
    expect(py?.functions[0]?.params.map((p) => p.name)).toEqual(["price"]);

    const java = scanSourceTreeSitter(
      "Cart.java",
      "public class Cart {\n    public int add(int price) {\n        int total = price;\n        return total;\n    }\n}\n",
    );
    expect(java?.classes.map((c) => c.name)).toEqual(["Cart"]);
    expect(java?.functions.map((f) => f.name)).toContain("add");

    const cs = scanSourceTreeSitter(
      "Cart.cs",
      "public class Cart {\n    public int Add(int price) {\n        var total = price;\n        return total;\n    }\n}\n",
    );
    expect(cs?.classes.map((c) => c.name)).toEqual(["Cart"]);
    expect(cs?.functions.map((f) => f.name)).toContain("Add");

    const go = scanSourceTreeSitter(
      "cart.go",
      "type Cart struct {\n    Total int\n}\nfunc (c *Cart) Add(price int) int {\n    next := price\n    return next\n}\n",
    );
    expect(go?.classes.map((c) => c.name)).toEqual(["Cart"]);
    expect(go?.functions.map((f) => `${f.ownerClass ?? ""}.${f.name}`)).toContain("Cart.Add");

    const rs = scanSourceTreeSitter(
      "cart.rs",
      "struct Cart { total: i32 }\nimpl Cart {\n    fn add(&self, price: i32) -> i32 {\n        let next = price;\n        next\n    }\n}\n",
    );
    expect(rs?.classes.map((c) => c.name)).toEqual(expect.arrayContaining(["Cart"]));
    expect(rs?.functions.map((f) => f.name)).toContain("add");
    expect(rs?.functions.find((f) => f.name === "add")?.ownerClass).toBe("Cart");

    const rb = scanSourceTreeSitter(
      "cart.rb",
      "class Cart\n  def add(price)\n    total = price\n    total\n  end\nend\n",
    );
    expect(rb?.classes.map((c) => c.name)).toEqual(["Cart"]);
    expect(rb?.functions.map((f) => f.name)).toContain("add");
  });

  it("builds a code map when SYNC_RATE_SCANNER is tree-sitter", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "sync-rate-tsitter-"));
    fs.writeFileSync(
      path.join(root, "shop.ts"),
      "export class Cart { add(price: number) { const next = price; return next; } }\n",
    );
    const { graph, scanner } = buildStaticCodeMap(root, { projectName: "shop", scanner: "tree-sitter" });
    expect(scanner).toBe("tree-sitter");
    expect(graph.nodes.some((n) => n.type === "class" && n.name === "Cart")).toBe(true);
    expect(graph.nodes.some((n) => n.type === "function" && n.name.includes("add"))).toBe(true);
  });

  it("falls back to legacy for unsupported extensions", () => {
    const scan = createScanner("tree-sitter");
    const kt = scan("Cart.kt", "class Cart {\n    fun add(price: Int): Int {\n        val total = price\n        return total\n    }\n}\n");
    expect(kt.classes.map((c) => c.name)).toEqual(["Cart"]);
    expect(kt.functions.map((f) => f.name)).toContain("add");
  });
});
