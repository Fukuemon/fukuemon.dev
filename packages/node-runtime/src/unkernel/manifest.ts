/** 起点 JSON `node/<material-id>.json` のうち、起動とライセンスの表示に使う値（scripts/unkernel-images.mts が作る）。 */
export type Manifest = {
  osId: string;
  nmId: string;
  unkernelVersion: string;
  os: { path: string };
  nm: { path: string };
  kernel: { path: string };
  notice: { os: string; nm: string; kernel: string };
  sbom: { os: string; nm: string; kernel: string };
};

const record = (value: unknown, name: string): Record<string, unknown> => {
  if (typeof value !== "object" || value === null) throw new Error(`${name} が無い`);
  return { ...value };
};

const text = (value: unknown, name: string): string => {
  if (typeof value !== "string" || value === "") throw new Error(`${name} が無い`);
  return value;
};

const file = (value: unknown, name: string) => ({
  path: text(record(value, name)["path"], `${name}.path`),
});

const parts = (value: unknown, name: string) => {
  const items = record(value, name);
  return {
    os: text(items["os"], `${name}.os`),
    nm: text(items["nm"], `${name}.nm`),
    kernel: text(items["kernel"], `${name}.kernel`),
  };
};

/**
 * 未知の JSON 値を検証し、`schemaVersion: 1` の起点マニフェスト（`Manifest`）を返す。
 *
 * @param value - 起点 JSON をパースした未知の値
 * @returns 検証済みの `Manifest`
 * @throws {Error} `schemaVersion` が 1 でないとき、または必須フィールドが欠けているとき
 */
export function parseManifest(value: unknown): Manifest {
  const manifest = record(value, "manifest");
  if (manifest["schemaVersion"] !== 1) throw new Error("知らない schemaVersion");
  return {
    osId: text(manifest["osId"], "osId"),
    nmId: text(manifest["nmId"], "nmId"),
    unkernelVersion: text(manifest["unkernelVersion"], "unkernelVersion"),
    os: file(manifest["os"], "os"),
    nm: file(manifest["nm"], "nm"),
    kernel: file(manifest["kernel"], "kernel"),
    notice: parts(manifest["notice"], "notice"),
    sbom: parts(manifest["sbom"], "sbom"),
  };
}
