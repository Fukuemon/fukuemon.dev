/** プロフィールの活動 1 つ。text は団体の名前、title はその団体での肩書き。href があるものは、活動のリンクにする */
export type Role = {
  readonly text: string;
  readonly title: string;
  readonly href?: string;
};

/** 肩書きに、活動のリンクの通し番号を付けたもの。番号は E2E の data-testid に使う */
export type NumberedRole = Role & {
  /** href がある肩書きだけに、0 から並びの順に付ける */
  readonly activityIndex: number | undefined;
};

/** href がある肩書きにだけ、0 から並びの順に通し番号を付ける */
export function numberActivities(roles: readonly Role[]): NumberedRole[] {
  let next = 0;
  return roles.map((role) => ({ ...role, activityIndex: role.href ? next++ : undefined }));
}
