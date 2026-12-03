# ADR-0006: Vite+ を、apps/web の build のキャッシュ、apps/playground の実行、packages/ui のテストに限って使う

Vite+ は `apps/web` の build のキャッシュ、`apps/playground` の dev、build、preview、`packages/ui` の test だけに使い、Astro は置き換えない。  
lint、format、install、ほかのチェックは pnpm の script から devDependencies のツールを直接呼び、CI はタスクのキャッシュを持ち越さない。  
Astro の dev と build を外側から駆動する方法が無く、チェックがキャッシュに誤って当たると実行されないまま通ったことになるためである。
