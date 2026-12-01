// iOS Safari keeps a stale layout viewport for a moment after a rotate, which
// leaves a black strip above or below the game. Size the page to the visual
// viewport, and measure again after a short delay once iOS has caught up.

const IOS_REMEASURE_MS = [0, 50, 150, 350];

export const APP_VIEWPORT_EVENT = "appviewport";

let lastKey = "";

export function viewportWidth(): number {
    return window.visualViewport?.width ?? window.innerWidth;
}

export function viewportHeight(): number {
    return window.visualViewport?.height ?? window.innerHeight;
}

export function applyViewportSize(): void {
    const view = window.visualViewport;
    const width = Math.round(view?.width ?? window.innerWidth);
    const height = Math.round(view?.height ?? window.innerHeight);
    const top = Math.round(view?.offsetTop ?? 0);
    const left = Math.round(view?.offsetLeft ?? 0);
    if (width <= 0 || height <= 0) {
        return;
    }
    const key = `${width}x${height}+${top}+${left}`;
    const root = document.documentElement;
    root.style.setProperty("--app-width", `${width}px`);
    root.style.setProperty("--app-height", `${height}px`);
    root.style.setProperty("--app-top", `${top}px`);
    root.style.setProperty("--app-left", `${left}px`);
    // So the canvas reads its new offset size this frame, not a stale one
    void document.body?.offsetHeight;
    if (key !== lastKey) {
        lastKey = key;
        window.dispatchEvent(new Event(APP_VIEWPORT_EVENT));
    }
}

export function startViewportFit(): () => void {
    const timers: number[] = [];
    const measure = () => applyViewportSize();
    const measureAfterRotate = () => {
        measure();
        for (const id of timers) {
            window.clearTimeout(id);
        }
        timers.length = 0;
        for (const wait of IOS_REMEASURE_MS) {
            timers.push(window.setTimeout(measure, wait));
        }
    };
    measure();
    window.addEventListener("resize", measureAfterRotate);
    window.addEventListener("orientationchange", measureAfterRotate);
    window.visualViewport?.addEventListener("resize", measureAfterRotate);
    window.visualViewport?.addEventListener("scroll", measure);
    return () => {
        window.removeEventListener("resize", measureAfterRotate);
        window.removeEventListener("orientationchange", measureAfterRotate);
        window.visualViewport?.removeEventListener("resize", measureAfterRotate);
        window.visualViewport?.removeEventListener("scroll", measure);
        for (const id of timers) {
            window.clearTimeout(id);
        }
    };
}
