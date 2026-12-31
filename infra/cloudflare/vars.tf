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

variable "runtime_images_worker_name" {
  description = "実行環境のイメージを配信する Worker の名前 (apps/runtime-images/wrangler.jsonc の name と一致させる)"
  type        = string
  default     = "fukuemon-dev-runtime-images"
}

variable "dev_shell_worker_name" {
  description = "dev 環境のシェルのイメージを配信する Worker の名前"
  type        = string
  default     = "fukuemon-dev-shell-dev"
}

variable "dev_runtime_images_worker_name" {
  description = "dev 環境の実行環境のイメージを配信する Worker の名前 (apps/runtime-images/wrangler.jsonc の env.dev.name と一致させる)"
  type        = string
  default     = "fukuemon-dev-runtime-images-dev"
}

variable "preview_worker_name" {
  description = "プレビューの中継のページを配信する Worker の名前 (apps/preview/wrangler.jsonc の name と一致させる)"
  type        = string
  default     = "fukuemon-dev-preview"
}

variable "dev_preview_worker_name" {
  description = "dev 環境のプレビューの中継のページを配信する Worker の名前 (apps/preview/wrangler.jsonc の env.dev.name と一致させる)"
  type        = string
  default     = "fukuemon-dev-preview-dev"
}
