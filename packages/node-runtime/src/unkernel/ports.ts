import type { OpenPort } from "../types";
import type { Vm } from "./vm";

const POLL_MS = 250;
const LISTEN_STATE = "0A";

/** /proc/net/tcp と /proc/net/tcp6 の中身から、待ち受けているポートを昇順で返す。 */
export function listeningPorts(table: string): number[] {
  const ports = new Set<number>();
  for (const line of table.split("\n")) {
    const [, local, , state] = line.trim().split(/\s+/);
    const hex = local?.split(":")[1];
    if (state === LISTEN_STATE && hex !== undefined) ports.add(Number.parseInt(hex, 16));
  }
  return [...ports].sort((a, b) => a - b);
}

/** プレビューの origin の、ポートの URL と iframe の属性。 */
export const previewPort = (previewOrigin: string, port: number): OpenPort => ({
  port,
  url: `${previewOrigin}/__uk/${port}/`,
  relayUrl: `${previewOrigin}/__relay/${port}`,
  sandbox: "allow-scripts allow-same-origin allow-forms allow-modals allow-popups",
  allow: "cross-origin-isolated",
});

/**
 * 待ち受けているポートを 250 ms ごとに読み、変わったときに知らせる。
 * Node は `::` で待ち受けると tcp6 にだけ現れるので、両方を読む。
 */
export function watchPorts(vm: Pick<Vm, "exec">, onChange: (ports: readonly number[]) => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  let last = "";
  const poll = async () => {
    try {
      const { stdout } = await vm.exec("cat", ["/proc/net/tcp", "/proc/net/tcp6"]);
      const ports = listeningPorts(new TextDecoder().decode(stdout));
      const key = ports.join(",");
      if (!stopped && key !== last) {
        last = key;
        onChange(ports);
      }
    } catch (error) {
      console.warn("ポートの一覧を読めない", error);
    }
    if (!stopped) timer = setTimeout(() => void poll(), POLL_MS);
  };
  void poll();
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
