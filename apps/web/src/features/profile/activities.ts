/** プロフィールの肩書き 1 つ。href があるものは、活動のリンクにする */
export interface Role {
  readonly text: string;
  readonly href?: string;
}

/** 肩書きに、活動のリンクの通し番号を付けたもの。番号は E2E の data-testid に使う */
export interface NumberedRole extends Role {
  /** href がある肩書きだけに、0 から並びの順に付ける */
  readonly activityIndex: number | undefined;
}

/** href がある肩書きにだけ、0 から並びの順に通し番号を付ける */
export function numberActivities(roles: readonly Role[]): NumberedRole[] {
  let next = 0;
  return roles.map((role) => ({ ...role, activityIndex: role.href ? next++ : undefined }));
}
