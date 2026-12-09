export const TURNSTILE_SCRIPT_URL =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

export const CAPTCHA_ERROR_MESSAGE = "Please complete the check and try again";

export type TurnstileRenderOptions = {
  sitekey: string;
  action?: string;
  theme?: "light" | "dark" | "auto";
  size?: "normal" | "flexible" | "compact";
  callback?: (token: string) => void;
  "expired-callback"?: () => void;
  "timeout-callback"?: () => void;
  "error-callback"?: (errorCode?: string) => void;
};

export type TurnstileApi = {
  render: (container: HTMLElement, options: TurnstileRenderOptions) => string;
  reset: (widgetId?: string) => void;
  remove: (widgetId: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

export function getTurnstileSiteKey(
  env: Record<string, string | boolean | undefined> = import.meta.env,
): string | null {
  const raw = env["VITE_TURNSTILE_SITE_KEY"];
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function isSubmitBlockedByCaptcha(params: {
  siteKey: string | null;
  captchaToken: string | null;
}): boolean {
  return Boolean(params.siteKey) && !params.captchaToken;
}

const CAPTCHA_ERROR_PATTERNS = [
  "captcha",
  "turnstile",
  "challenge",
  "bot verification",
  "human verification",
];

export function isCaptchaError(error: unknown): boolean {
  const raw =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : error &&
            typeof error === "object" &&
            "message" in error &&
            typeof error.message === "string"
          ? error.message
          : "";
  const lower = raw.toLowerCase();
  return CAPTCHA_ERROR_PATTERNS.some((pattern) => lower.includes(pattern));
}

let scriptLoadPromise: Promise<TurnstileApi> | null = null;

/**
 * Loads the Cloudflare Turnstile script once on the client.
 * Safely guards against server-side rendering.
 */
export function loadTurnstileScript(): Promise<TurnstileApi> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return Promise.reject(new Error("Turnstile can only load in the browser."));
  }

  if (window.turnstile) {
    return Promise.resolve(window.turnstile);
  }

  if (scriptLoadPromise) {
    return scriptLoadPromise;
  }

  scriptLoadPromise = new Promise<TurnstileApi>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src^="https://challenges.cloudflare.com/turnstile/v0/api.js"]',
    );

    const handleLoad = () => {
      if (window.turnstile) {
        resolve(window.turnstile);
      } else {
        scriptLoadPromise = null;
        reject(new Error("Turnstile API unavailable after script load."));
      }
    };

    const handleError = () => {
      scriptLoadPromise = null;
      reject(new Error("Failed to load Turnstile script."));
    };

    if (existing) {
      existing.addEventListener("load", handleLoad, { once: true });
      existing.addEventListener("error", handleError, { once: true });
      return;
    }

    const script = document.createElement("script");
    script.src = TURNSTILE_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.addEventListener("load", handleLoad, { once: true });
    script.addEventListener("error", handleError, { once: true });
    document.head.appendChild(script);
  });

  return scriptLoadPromise;
}
