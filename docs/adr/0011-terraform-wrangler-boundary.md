# ADR-0011: 基盤の設定を Terraform が、アプリの deploy と runtime の設定を Wrangler が管理し、1 つのリソースを両方から管理しない

zone と Workers の custom domain は Terraform が、Worker の script、静的アセット、runtime の設定は Wrangler が管理する。  
Worker の script を Terraform で管理すると apply の権限が日常の CI へ降り、runtime の設定を state に載せると state が機密になるためである。
