# packages/content-model の ADR の索引

## Content Model

| ADR                                          | 題                                                                                              |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| [ADR-0001](0001-content-id.md)               | 記事の安定した識別子を contentId として持ち、Astro の id と分ける                               |
| [ADR-0002](0002-related-as-one-way-edges.md) | 記事の関係を contentId から contentId への片方向の辺として持ち、Astro の reference() を使わない |
| [ADR-0003](0003-astro-independence.md)       | @fukuemon/content-model を Astro に依存させず、zod だけに依存する純粋な関数にする               |
