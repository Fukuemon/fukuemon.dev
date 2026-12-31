import { RUNTIME_IMAGES_ORIGIN } from "../../shared/lib/runtime-origins";
import { type LicenseLink, licenseLinks } from "./manifest.logic";

/** 起点 JSON を読んだ結果。 */
export type LicenseLoad =
  | { kind: "found"; links: LicenseLink[] }
  | { kind: "not-found" }
  | { kind: "unavailable" };

const NOT_FOUND = 404;

/**
 * 教材の起点 JSON を読み、ライセンスのリンクにする。404 は not-found、通信の失敗と JSON の破損は unavailable にする。例外は投げない。
 *
 * @param materialId 形を確かめた教材の ID
 */
export async function loadLicenseLinks(materialId: string): Promise<LicenseLoad> {
  try {
    const response = await fetch(`${RUNTIME_IMAGES_ORIGIN}/images/node/${materialId}.json`);
    if (response.status === NOT_FOUND) return { kind: "not-found" };
    if (!response.ok) return { kind: "unavailable" };
    const links = licenseLinks(await response.json(), materialId, RUNTIME_IMAGES_ORIGIN);
    return links ? { kind: "found", links } : { kind: "unavailable" };
  } catch {
    return { kind: "unavailable" };
  }
}
