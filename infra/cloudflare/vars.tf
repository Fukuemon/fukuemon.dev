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
  default     = "fukuemon-dev-dev"
}

variable "dev_playground_worker_name" {
  description = "dev 環境のプレイグラウンドを配信する Worker の名前 (apps/playground/wrangler.jsonc の env.dev.name と一致させる)"
  type        = string
  default     = "fukuemon-dev-play-dev"
}

variable "dev_docs_worker_name" {
  description = "dev 環境のドキュメントサイトを配信する Worker の名前 (apps/docs-site/wrangler.jsonc の env.dev.name と一致させる)"
  type        = string
  default     = "fukuemon-dev-docs-dev"
}

variable "shell_worker_name" {
  description = "シェルのイメージを配信する Worker の名前 (apps/shell/wrangler.jsonc の name と一致させる)"
  type        = string
  default     = "fukuemon-dev-shell"
}

variable "dev_shell_worker_name" {
  description = "dev 環境のシェルのイメージを配信する Worker の名前 (apps/shell/wrangler.jsonc の env.dev.name と一致させる)"
  type        = string
  default     = "fukuemon-dev-shell-dev"
}

variable "shell_images_bucket_name" {
  description = "シェルのイメージを置く R2 のバケットの名前 (apps/shell/wrangler.jsonc の r2_buckets の bucket_name と一致させる)"
  type        = string
  default     = "fukuemon-dev-shell-images"
}

variable "dev_shell_images_bucket_name" {
  description = "dev 環境のシェルのイメージを置く R2 のバケットの名前 (apps/shell/wrangler.jsonc の env.dev の r2_buckets の bucket_name と一致させる)"
  type        = string
  default     = "fukuemon-dev-shell-images-dev"
}
