/**
 * Node のサンプルの ID。一覧のページと同じ順に並べる。
 *
 * unkernel の教材の一覧を作る `scripts/unkernel-materials.mts` が Node.js で直接読むので、import を持たせない。
 */
export const NODE_SAMPLE_IDS = ["react-vite", "react-hono", "hono", "node-http"] as const;

/** Node のサンプルの ID。 */
export type NodeSampleId = (typeof NODE_SAMPLE_IDS)[number];
