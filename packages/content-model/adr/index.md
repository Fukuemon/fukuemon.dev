# packages/content-model の ADR の索引

## Content Model

| ADR                                                     | 決定                                                                                            |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| [content-id](content-id.md)                             | 記事の安定した識別子を contentId として持ち、Astro の id と分ける                               |
| [related-as-one-way-edges](related-as-one-way-edges.md) | 記事の関係を contentId から contentId への片方向の辺として持ち、Astro の reference() を使わない |
| [astro-independence](astro-independence.md)             | @fukuemon/content-model を Astro に依存させず、zod だけに依存する純粋な関数にする               |
