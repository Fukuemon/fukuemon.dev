resource "cloudflare_workers_custom_domain" "site" {
  account_id = var.account_id
  hostname   = var.zone_name
  service    = var.worker_name
  zone_id    = cloudflare_zone.site.id
}

resource "cloudflare_workers_custom_domain" "playground" {
  account_id = var.account_id
  hostname   = "play.${var.zone_name}"
  service    = var.playground_worker_name
  zone_id    = cloudflare_zone.site.id
}

resource "cloudflare_workers_custom_domain" "docs" {
  account_id = var.account_id
  hostname   = "docs.${var.zone_name}"
  service    = var.docs_worker_name
  zone_id    = cloudflare_zone.site.id
}

resource "cloudflare_workers_custom_domain" "runtime_images" {
  account_id = var.account_id
  hostname   = "runtime-images.${var.zone_name}"
  service    = var.runtime_images_worker_name
  zone_id    = cloudflare_zone.site.id
}

resource "cloudflare_workers_custom_domain" "preview" {
  account_id = var.account_id
  hostname   = "preview.${var.zone_name}"
  service    = var.preview_worker_name
  zone_id    = cloudflare_zone.site.id
}

# dev 環境のホスト名は 1 階層のサブドメインにする。
# 無料の SSL ユニバーサル証明書は *.<zone> の 1 階層だけを覆うため、dev.play.<zone> は使えない
resource "cloudflare_workers_custom_domain" "dev_site" {
  account_id = var.account_id
  hostname   = "dev.${var.zone_name}"
  service    = var.dev_worker_name
  zone_id    = cloudflare_zone.site.id
}

resource "cloudflare_workers_custom_domain" "dev_playground" {
  account_id = var.account_id
  hostname   = "dev-play.${var.zone_name}"
  service    = var.dev_playground_worker_name
  zone_id    = cloudflare_zone.site.id
}

resource "cloudflare_workers_custom_domain" "dev_docs" {
  account_id = var.account_id
  hostname   = "dev-docs.${var.zone_name}"
  service    = var.dev_docs_worker_name
  zone_id    = cloudflare_zone.site.id
}

resource "cloudflare_workers_custom_domain" "dev_runtime_images" {
  account_id = var.account_id
  hostname   = "dev-runtime-images.${var.zone_name}"
  service    = var.dev_runtime_images_worker_name
  zone_id    = cloudflare_zone.site.id
}

resource "cloudflare_workers_custom_domain" "dev_preview" {
  account_id = var.account_id
  hostname   = "dev-preview.${var.zone_name}"
  service    = var.dev_preview_worker_name
  zone_id    = cloudflare_zone.site.id
}
