# constraint: apply 用の token に R2 の権限を与えないので手元の bootstrap で作り、消すとイメージが失われるので prevent_destroy を付ける
resource "cloudflare_r2_bucket" "runtime_images" {
  account_id    = var.account_id
  name          = var.runtime_images_bucket_name
  location      = var.location
  storage_class = "Standard"

  lifecycle {
    prevent_destroy = true
  }
}

resource "cloudflare_r2_bucket" "dev_runtime_images" {
  account_id    = var.account_id
  name          = var.dev_runtime_images_bucket_name
  location      = var.location
  storage_class = "Standard"

  lifecycle {
    prevent_destroy = true
  }
}
