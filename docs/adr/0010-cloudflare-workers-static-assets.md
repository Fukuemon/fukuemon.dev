# ADR-0010: 配信に Cloudflare Workers Static Assets を使い、Pages を使わない

サイト、プレイグラウンド、ドキュメントサイトを、Cloudflare Workers Static Assets で配信する。  
Pages は project を非対話の deploy で作れず、Terraform の project の設定が secret と binding を持って Wrangler の secret の投入と衝突するためである。
