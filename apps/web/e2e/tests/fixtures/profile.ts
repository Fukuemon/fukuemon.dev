import type { Page } from "@playwright/test";

// constraint: トップのプロフィールの活動のリンクは、apps/web/src/features/profile/profile.logic.ts の roles の並びと同じ順にする
/** トップのプロフィールの活動のリンクの、団体の名前、肩書き、URL の期待値。 */
export const PROFILE_ACTIVITIES = [
  { name: "GDG Greater Kwansai", title: "Organizer", url: "https://x.com/gdgkwansai" },
  { name: "Alpha+Project", title: "Teaching Assistant", url: "https://greek-academy.org/" },
] as const;

/** 活動のリンクの先へのリクエストに空のページを返す。団体のページを E2E から開かない */
export const stubActivityPages = (page: Page) =>
  Promise.all(
    PROFILE_ACTIVITIES.map(({ url }) =>
      page.route(`${url}**`, (route) =>
        route.fulfill({ contentType: "text/html", body: "<!doctype html><title>stub</title>" }),
      ),
    ),
  );
