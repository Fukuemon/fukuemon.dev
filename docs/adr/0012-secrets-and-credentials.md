# ADR-0012: runtime の secret を Terraform の state に載せず、credential を deploy と apply の 2 系統に分ける

runtime の secret は `wrangler secret put` で、手で起動する特権の workflow か運用者の手元からだけ入れ、Terraform の state に載せない。  
check の成功で動く deploy の workflow は deploy の範囲の token だけを持ち、apply の token は手で起動して environment の承認を挟む workflow だけが使う。  
state と自動の workflow から、権限の大きい値が漏れないためである。
