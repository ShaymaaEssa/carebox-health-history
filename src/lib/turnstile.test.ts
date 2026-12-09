import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  CAPTCHA_ERROR_MESSAGE,
  getTurnstileSiteKey,
  isCaptchaError,
  isSubmitBlockedByCaptcha,
  loadTurnstileScript,
  TURNSTILE_SCRIPT_URL,
} from "./turnstile";

describe("turnstile helpers", () => {
  it("reads and trims VITE_TURNSTILE_SITE_KEY and returns null when missing or blank", () => {
    assert.equal(getTurnstileSiteKey({}), null);
    assert.equal(getTurnstileSiteKey({ VITE_TURNSTILE_SITE_KEY: "" }), null);
    assert.equal(getTurnstileSiteKey({ VITE_TURNSTILE_SITE_KEY: "   " }), null);
    assert.equal(
      getTurnstileSiteKey({ VITE_TURNSTILE_SITE_KEY: "  1x00000000000000000000AA  " }),
      "1x00000000000000000000AA",
    );
  });

  it("blocks submit only when a site key is configured and no token is available", () => {
    assert.equal(isSubmitBlockedByCaptcha({ siteKey: null, captchaToken: null }), false);
    assert.equal(isSubmitBlockedByCaptcha({ siteKey: "test-site-key", captchaToken: null }), true);
    assert.equal(isSubmitBlockedByCaptcha({ siteKey: "test-site-key", captchaToken: "" }), true);
    assert.equal(
      isSubmitBlockedByCaptcha({ siteKey: "test-site-key", captchaToken: "token-123" }),
      false,
    );
  });

  it("identifies captcha verification errors without misclassifying other auth errors", () => {
    assert.equal(isCaptchaError(new Error("captcha verification process failed")), true);
    assert.equal(isCaptchaError({ message: "Invalid Turnstile token" }), true);
    assert.equal(isCaptchaError("Challenge expired"), true);
    assert.equal(isCaptchaError(new Error("Invalid login credentials")), false);
    assert.equal(isCaptchaError(new Error("User already registered")), false);
    assert.equal(CAPTCHA_ERROR_MESSAGE, "Please complete the check and try again");
  });

  it("guards loadTurnstileScript against server-side execution", async () => {
    assert.ok(
      TURNSTILE_SCRIPT_URL.startsWith("https://challenges.cloudflare.com/turnstile/v0/api.js"),
    );
    await assert.rejects(() => loadTurnstileScript(), /Turnstile can only load in the browser/);
  });
});
