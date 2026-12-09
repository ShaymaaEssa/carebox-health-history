import { useEffect, useRef } from "react";

import { loadTurnstileScript } from "@/lib/turnstile";

type TurnstileWidgetProps = {
  siteKey: string;
  action: "signin" | "signup" | "forgot";
  resetSignal: number;
  onToken: (token: string | null) => void;
  onError: () => void;
};

export function TurnstileWidget({
  siteKey,
  action,
  resetSignal,
  onToken,
  onError,
}: TurnstileWidgetProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<string | null>(null);
  const onTokenRef = useRef(onToken);
  const onErrorRef = useRef(onError);
  const initialResetSignalRef = useRef(resetSignal);

  onTokenRef.current = onToken;
  onErrorRef.current = onError;

  useEffect(() => {
    if (typeof window === "undefined" || !containerRef.current) return;

    let cancelled = false;

    void loadTurnstileScript()
      .then((turnstile) => {
        if (cancelled || !containerRef.current) return;
        widgetIdRef.current = turnstile.render(containerRef.current, {
          sitekey: siteKey,
          action,
          theme: "auto",
          size: "flexible",
          callback: (token) => {
            onTokenRef.current(token);
          },
          "expired-callback": () => {
            onTokenRef.current(null);
          },
          "timeout-callback": () => {
            onTokenRef.current(null);
            onErrorRef.current();
          },
          "error-callback": () => {
            onTokenRef.current(null);
            onErrorRef.current();
          },
        });
      })
      .catch(() => {
        if (cancelled) return;
        onTokenRef.current(null);
        onErrorRef.current();
      });

    return () => {
      cancelled = true;
      const widgetId = widgetIdRef.current;
      widgetIdRef.current = null;
      if (widgetId !== null && typeof window !== "undefined") {
        try {
          window.turnstile?.remove(widgetId);
        } catch {
          // Ignore cleanup errors if the widget was already removed.
        }
      }
    };
  }, [siteKey, action]);

  useEffect(() => {
    if (resetSignal === initialResetSignalRef.current) return;
    const widgetId = widgetIdRef.current;
    if (widgetId !== null && typeof window !== "undefined") {
      try {
        window.turnstile?.reset(widgetId);
      } catch {
        // Ignore reset errors if the widget is no longer mounted.
      }
    }
  }, [resetSignal]);

  return <div ref={containerRef} className="min-h-[65px] w-full" />;
}
