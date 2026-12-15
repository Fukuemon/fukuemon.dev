/**
 * Oxlint の jsPlugins に渡す plugin。スキル setup-e2e-lint が、e2e-authoring-rule.mjs と同じディレクトリにコピーする。
 * Oxlint は、rules を持つ plugin を default export するファイルを読む。規則のファイルは rule を名前付きで export するので、ここで包む。
 */
import { rule } from "./e2e-authoring-rule.mjs";

export default {
  meta: { name: "e2e" },
  rules: { "e2e-authoring-rule": rule },
};
