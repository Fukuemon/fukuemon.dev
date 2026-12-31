variable "account_id" {
  description = "Cloudflare の account ID"
  type        = string
}

variable "state_bucket_name" {
  description = "Terraform state を置く R2 バケットの名前"
  type        = string
}

variable "location" {
  description = "R2 バケットのロケーション"
  type        = string
  default     = "apac"
}

variable "runtime_images_bucket_name" {
  description = "実行環境のイメージを置く R2 のバケットの名前 (apps/runtime-images/wrangler.jsonc の r2_buckets の bucket_name と一致させる)"
  type        = string
  default     = "fukuemon-dev-runtime-images"
}

variable "dev_runtime_images_bucket_name" {
  description = "dev 環境の実行環境のイメージを置く R2 のバケットの名前 (apps/runtime-images/wrangler.jsonc の env.dev の r2_buckets の bucket_name と一致させる)"
  type        = string
  default     = "fukuemon-dev-runtime-images-dev"
}
