import {
  enableFallbackPlayer,
  missingRuntimeFeatures,
  showCompatibilityFallback,
} from "./compat";

async function startWorkstation(): Promise<void> {
  enableFallbackPlayer();
  if (missingRuntimeFeatures().length) {
    showCompatibilityFallback(
      "این مرورگر امکانات لازم برای کارگاه تعاملی را ندارد. از نمایشگر سادهٔ زیر یا مرورگر به‌روز استفاده کنید.",
    );
    return;
  }
  try {
    // Keep React, its renderer, App and CSS in one deferred workstation chunk.
    const { mountWorkstation } = await import("./workstation");
    const container = document.getElementById("root");
    if (!container) throw new Error("Missing workstation container");
    const fallbackMessage =
      "کارگاه تعاملی اجرا نشد. صفحه را دوباره بارگذاری کنید یا از نمایشگر سادهٔ زیر استفاده کنید.";
    mountWorkstation(
      container,
      () => {
        const fallback = document.getElementById("compatibility-fallback");
        if (fallback) fallback.hidden = true;
      },
      () => showCompatibilityFallback(fallbackMessage),
    );
  } catch {
    showCompatibilityFallback(
      "کارگاه تعاملی بارگذاری نشد. اتصال را بررسی و صفحه را دوباره بارگذاری کنید؛ نمایشگر سادهٔ زیر همچنان در دسترس است.",
    );
  }
}

void startWorkstation();
