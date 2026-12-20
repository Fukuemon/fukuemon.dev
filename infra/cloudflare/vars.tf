# plan のログは public repo では誰でも読める。sensitive を外すと ID が出る
variable "account_id" {
  description = "Cloudflare の account ID"
  type        = string
  sensitive   = true
}

variable "zone_id" {
  description = "既存 zone の ID (Cloudflare Registrar が作成済み)"
  type        = string
  sensitive   = true
}

variable "zone_name" {
  description = "サイトのドメイン名"
  type        = string
}

variable "worker_name" {
  description = "配信する Worker の名前 (apps/web/wrangler.jsonc の name と一致させる)"
  type        = string
  default     = "fukuemon-dev"
}

variable "playground_worker_name" {
  description = "プレイグラウンドを配信する Worker の名前 (apps/playground/wrangler.jsonc の name と一致させる)"
  type        = string
  default     = "fukuemon-dev-play"
}

variable "docs_worker_name" {
  description = "ドキュメントサイトを配信する Worker の名前 (apps/docs-site/wrangler.jsonc の name と一致させる)"
  type        = string
  default     = "fukuemon-dev-docs"
}

variable "dev_worker_name" {
  description = "dev 環境のサイトを配信する Worker の名前 (apps/web/wrangler.jsonc の env.dev.name と一致させる)"
  type        = string
  default     = "fukuemon-dev-staging"
}

variable "dev_playground_worker_name" {
  description = "dev 環境のプレイグラウンドを配信する Worker の名前 (apps/playground/wrangler.jsonc の env.dev.name と一致させる)"
  type        = string
  default     = "fukuemon-dev-play-staging"
}

variable "dev_docs_worker_name" {
  description = "dev 環境のドキュメントサイトを配信する Worker の名前 (apps/docs-site/wrangler.jsonc の env.dev.name と一致させる)"
  type        = string
  default     = "fukuemon-dev-docs-staging"
}
