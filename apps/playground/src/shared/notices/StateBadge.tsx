import { AnchoredStatusBadge, type AnchoredStatusBadgeProps } from "@fukuemon/ui";

/** 続いている状態のバッジ。testid は `playground-code-badge-<name>` と `playground-code-detail-<name>` にする。 */
export function StateBadge({
  name,
  ...props
}: Omit<AnchoredStatusBadgeProps, "testIds"> & { name: string }) {
  return (
    <AnchoredStatusBadge
      {...props}
      testIds={{
        badge: `playground-code-badge-${name}`,
        panel: `playground-code-detail-${name}`,
      }}
    />
  );
}
