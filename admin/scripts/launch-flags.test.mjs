// The launch flags are off unless the build sets them to "true".
import { test } from "node:test";
import assert from "node:assert/strict";
import { readLaunchFlags } from "../src/lib/launch-flags.ts";

test("both flags are off when unset or empty", () => {
  assert.deepEqual(readLaunchFlags({}), { billingEnabled: false, ssoEnabled: false });
  assert.deepEqual(readLaunchFlags({ billing: "", sso: "" }), { billingEnabled: false, ssoEnabled: false });
});

test("only true or 1 turns a flag on, each on its own", () => {
  assert.deepEqual(readLaunchFlags({ billing: "true" }), { billingEnabled: true, ssoEnabled: false });
  assert.deepEqual(readLaunchFlags({ sso: "1" }), { billingEnabled: false, ssoEnabled: true });
  assert.deepEqual(readLaunchFlags({ billing: " TRUE ", sso: "true" }), { billingEnabled: true, ssoEnabled: true });
  assert.equal(readLaunchFlags({ billing: "false", sso: "no" }).billingEnabled, false);
  assert.equal(readLaunchFlags({ billing: "false", sso: "no" }).ssoEnabled, false);
});
