// iOS Safari keeps a stale layout viewport for a moment after a rotate, and
// its toolbar can show or hide. Remeasure after a short delay once it has
// caught up. Size with the visual viewport's width and height only: never
// apply offsetTop/offsetLeft, which left a black strip at the bottom.
// Standalone (home-screen) launches also report a stale size on the first
// paint, so measure again after load.

const IOS_REMEASURE_MS = [0, 50, 150, 350];
const LOAD_REMEASURE_MS = [0, 50, 150, 350, 600];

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
    // So the canvas and UI read their new size this frame, not a stale one
    void document.body?.offsetHeight;
    void document.getElementById("root")?.offsetHeight;
    if (key !== lastKey) {
        lastKey = key;
        window.dispatchEvent(new Event(APP_VIEWPORT_EVENT));
    }
}

export function startViewportFit(): () => void {
    const timers: number[] = [];
    let raf = 0;
    const measure = () => applyViewportSize();
    const measureAfterChange = () => {
        measure();
        if (raf) {
            cancelAnimationFrame(raf);
        }
        raf = requestAnimationFrame(() => {
            raf = 0;
            measure();
        });
        for (const id of timers) {
            window.clearTimeout(id);
        }
        timers.length = 0;
        for (const wait of IOS_REMEASURE_MS) {
            timers.push(window.setTimeout(measure, wait));
        }
    };
    const measureAfterLoad = () => {
        for (const wait of LOAD_REMEASURE_MS) {
            timers.push(window.setTimeout(measure, wait));
        }
    };
    measure();
    window.addEventListener("resize", measureAfterChange);
    window.addEventListener("orientationchange", measureAfterChange);
    window.addEventListener("pageshow", measureAfterLoad);
    window.addEventListener("load", measureAfterLoad);
    window.visualViewport?.addEventListener("resize", measureAfterChange);
    window.visualViewport?.addEventListener("scroll", measureAfterChange);
    if (document.readyState === "complete") {
        measureAfterLoad();
    }
    return () => {
        window.removeEventListener("resize", measureAfterChange);
        window.removeEventListener("orientationchange", measureAfterChange);
        window.removeEventListener("pageshow", measureAfterLoad);
        window.removeEventListener("load", measureAfterLoad);
        window.visualViewport?.removeEventListener("resize", measureAfterChange);
        window.visualViewport?.removeEventListener("scroll", measureAfterChange);
        if (raf) {
            cancelAnimationFrame(raf);
        }
        for (const id of timers) {
            window.clearTimeout(id);
        }
    };
}
