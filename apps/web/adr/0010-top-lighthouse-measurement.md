# ADR-0010: トップの Lighthouse の合否を、Metal の GPU と simulate のスロットリングで 5 回測った中央値で判定する

トップの合否は `pnpm run measure:top` で、GPU を Metal、スロットリングを simulate にして 5 回測った中央値で判定し、庭を出すトップでは `lcpIsFcp` の回を除く。  
多くの訪問者は GPU で庭を描くと見込み、PRD の条件が Lighthouse のデフォルトの mobile を指して PageSpeed Insights でも測り直せるためである。

# apps/playground/adr/
