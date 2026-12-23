/** Oxlint の jsPlugins に渡す plugin。スキル setup-fvsa-lint が、fvsa-rule.mjs と同じディレクトリにコピーする。 */
// constraint: Oxlint は、rules を持つ plugin を default export するファイルを読む。規則のファイルは rule を名前付きで export するので、ここで包む
import { roleRule, rule } from "./fvsa-rule.mjs";
import { noExportAllRule } from "./no-export-all-rule.mjs";

export default {
  meta: { name: "fvsa" },
  rules: { "layer-dependencies": rule, "role-files": roleRule, "no-export-all": noExportAllRule },
};
