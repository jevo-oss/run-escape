// iOS Safari keeps a stale layout viewport for a moment after a rotate, and
// its toolbar can show or hide. Remeasure after a short delay once it has
// caught up. Size with the visual viewport's width and height only: never
// apply offsetTop/offsetLeft, which left a black strip at the bottom.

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
    if (width <= 0 || height <= 0) {
        return;
    }
    const key = `${width}x${height}`;
    const root = document.documentElement;
    root.style.setProperty("--app-width", `${width}px`);
    root.style.setProperty("--app-height", `${height}px`);
    // A previous pass pinned the game with these offsets; clear any leftover.
    root.style.removeProperty("--app-top");
    root.style.removeProperty("--app-left");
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
