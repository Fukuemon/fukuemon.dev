import type { OpenPort } from "@fukuemon/node-runtime";
import { useEffect, useEffectEvent, useRef } from "react";

import { PREVIEW_TIMEOUT_MS } from "./messages.logic";
import { watchPreviewLoad } from "./preview-timeout.adapter";
import { toAssignedUrl } from "./preview-url.logic";

type PortFrameProps = {
  port: OpenPort;
  /** 開くパス。割り当ての URL の origin に付ける。 */
  path: string;
  /** 再読み込みと、欄から開くたびに増やす。iframe を作り直す。 */
  generation: number;
  /** iframe が PREVIEW_TIMEOUT_MS までに読み込まれないときに呼ぶ。 */
  onTimeout: (port: OpenPort) => void;
};

/** 1 つのポートのプレビューの iframe。generation が替わるたびに作り直し、読み込みを PREVIEW_TIMEOUT_MS まで待つ。 */
export function PortFrame({ port, path, generation, onTimeout }: PortFrameProps) {
  // constraint: Activity で隠すと Effect が止まり、見せると動き直す。読み込んだ世代を持ち、見せ直したときに上限を数え直さない
  const loaded = useRef<number>(undefined);
  const timeout = useEffectEvent(() => onTimeout(port));
  useEffect(
    () => watchPreviewLoad(generation, () => loaded.current, timeout, PREVIEW_TIMEOUT_MS),
    [generation],
  );
  return (
    <iframe
      allow={port.allow}
      key={generation}
      onLoad={() => {
        loaded.current = generation;
      }}
      sandbox={port.sandbox}
      src={toAssignedUrl(port.url, path) ?? port.url}
      title={`${port.port} 番のプレビュー`}
    />
  );
}
