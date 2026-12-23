/** `export * from` を失敗にする Oxlint の規則。再公開する名前を並べて、公開の一覧を読めるようにする。 */
export const noExportAllRule = {
  meta: {
    type: "problem",
    messages: {
      exportAll: "export * を使わず、再公開する名前を並べる (context/conventions/checks.md)",
    },
  },
  /** @param {{ report: (descriptor: { node: unknown; messageId: string }) => void }} context */
  create(context) {
    return {
      /** @param {unknown} node */
      ExportAllDeclaration(node) {
        context.report({ node, messageId: "exportAll" });
      },
    };
  },
};
