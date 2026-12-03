# ADR-0001: pnpm workspace の monorepo にし、package の境界を最初から物理的に分ける

アプリと共有のコードを pnpm workspace の package に分け、境界は後で切り出さずに最初から物理的に分ける。  
`packages/` に package を足すのは、2 つ以上の消費者が実在するときか、消費する側と別の理由で変わるときに限る。  
1 つの package のままだと、Content Model を Astro から独立させる規約を lint でしか守れず、違反が動いてしまう形で入るためである。
