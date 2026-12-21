# shell.<zone> の Worker が返すイメージのバケット。中身のアップロードは Terraform の管轄に含めない。
# apply 用の token に R2 の権限を与えないので、state のバケットと同じく手元の bootstrap で作る。
# 消すとイメージが失われるので、prevent_destroy を付ける
resource "cloudflare_r2_bucket" "shell_images" {
  account_id    = var.account_id
  name          = var.shell_images_bucket_name
  location      = var.location
  storage_class = "Standard"

  lifecycle {
    prevent_destroy = true
  }
}

resource "cloudflare_r2_bucket" "dev_shell_images" {
  account_id    = var.account_id
  name          = var.dev_shell_images_bucket_name
  location      = var.location
  storage_class = "Standard"

  lifecycle {
    prevent_destroy = true
  }
}
