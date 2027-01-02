import { NARROW_QUERY } from "../layout/useLayoutMode";

// constraint: PC の記事の枠は幅が 48rem 未満になるので、幅だけで分けると PC の行も折り返す
export const WRAP_MEDIA = `@media ${NARROW_QUERY} and (pointer: coarse)`;
