import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { noExportAllRule } from "./no-export-all-rule.mjs";

/** 規則の visitor に節点を 1 つ渡し、報告された内容を返す。 */
function reportsFor(nodeType) {
  const reports = [];
  const node = { type: nodeType };
  const visitor = noExportAllRule.create({ report: (descriptor) => reports.push(descriptor) });
  visitor[nodeType]?.(node);
  return { reports, node };
}

describe("no-export-all", () => {
  it("export * の節点を報告する", () => {
    const { reports, node } = reportsFor("ExportAllDeclaration");
    assert.deepEqual(reports, [{ node, messageId: "exportAll" }]);
    assert.ok(noExportAllRule.meta.messages.exportAll);
  });

  it("名前を並べた再公開は報告しない", () => {
    const { reports } = reportsFor("ExportNamedDeclaration");
    assert.deepEqual(reports, []);
  });
});
