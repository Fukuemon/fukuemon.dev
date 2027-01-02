import type { DatabaseStatus } from "@fukuemon/sql-runtime";
import { describe, expect, it } from "vitest";

import { createStore } from "../store/store";
import { resetFailureOf } from "./reset-failure.logic";

describe("resetFailureOf", () => {
  it.each([
    ["in-use", "in-use"],
    ["switched", "in-use"],
    ["ready", "other"],
  ] as const)("status が %s のときの理由は %s である", (kind, failure) => {
    expect(resetFailureOf(createStore<DatabaseStatus>({ kind }))).toBe(failure);
  });
});
