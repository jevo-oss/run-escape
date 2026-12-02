import { CSSProperties, memo, useCallback, useEffect, useRef } from "react";

import { isCoarsePointer } from "../../util/DeviceUtil";
import { GameClient } from "../client/GameClient";
import { InventorySlotView, UiSnapshot } from "../client/GameStore";
import { STICK_RADIUS, SharedTaps } from "../client/GameTouch";
import { t } from "../i18n";
import { AbilityButton, KitButtons } from "./AbilityButton";
import { InventoryItem } from "./InventoryItem";
import "./Mobile.css";

// How long after clicking a tap by hand the browser's own click for it is
// ignored, for any browser that does make one
const OWN_CLICK_MS = 400;

// Clicks the taps a browser won't, as a second finger's (see SharedTaps), so a
// level up can be picked with the thumb still on the stick
function clickSharedTaps(): void {
    const taps = new SharedTaps<EventTarget>();
    let clickedAt = -Infinity;
    const isTouch = (event: PointerEvent) => event.pointerType === "touch" && event.target;
    window.addEventListener(
        "pointerdown",
        (event) => {
            if (isTouch(event)) {
                taps.down(event.pointerId, event.target!, event.clientX, event.clientY);
            }
        },
        true,
    );
    window.addEventListener("pointerup", (event) => {
        if (isTouch(event)) {
            const tapped = taps.up(event.pointerId, event.target!, event.clientX, event.clientY);
            if (tapped instanceof HTMLElement) {
                clickedAt = performance.now();
                tapped.click();
            }
        }
    });
    window.addEventListener("pointercancel", (event) => taps.cancel(event.pointerId));
    window.addEventListener(
        "click",
        (event) => {
            if (event.isTrusted && performance.now() - clickedAt < OWN_CLICK_MS) {
                event.stopPropagation();
                event.preventDefault();
            }
        },
        true,
    );
}

// Phones and tablets: no pinch or long press menu over the game. iOS ignores the
// viewport's zoom settings and needs telling.
if (isCoarsePointer) {
    const prevent = (event: Event) => event.preventDefault();
    document.addEventListener("gesturestart", prevent);
    document.addEventListener("contextmenu", prevent);
    clickSharedTaps();
}

// Opened from the home screen, public/manifest.webmanifest has already done this
const INSTALLED_QUERY = "(display-mode: fullscreen), (display-mode: standalone)";

// Full screen and held sideways where the browser allows it (Android's does,
// an iPhone's doesn't). Has to be called from a tap.
export function enterFullscreen(): void {
    const page = document.documentElement;
    if (
        !isCoarsePointer ||
        document.fullscreenElement ||
        !page.requestFullscreen ||
        window.matchMedia(INSTALLED_QUERY).matches
    ) {
        return;
    }
    page.requestFullscreen({ navigationUI: "hide" }).catch(() => {});
}

type Props = {
    inventory: InventorySlotView[];
    overlay: UiSnapshot["overlay"];
    client: GameClient;
};

// What a run needs on a touch screen. The whole screen is the stick, with the
// buttons on top. Fingers go by pointer events on the zone, so the thumb stays
// on the stick while another finger taps (a click wouldn't fire for that one,
// which is why item taps finish on pointerup rather than click).
export const TouchControls = memo(function TouchControls({
    inventory,
    overlay,
    client,
}: Props): JSX.Element {
    const base = useRef<HTMLDivElement>(null);
    const knob = useRef<HTMLDivElement>(null);
    const stick = client.input.stick;

    // Every move a finger makes, so straight to the page rather than by React.
    // The UI's zoom scales this too, and pointers are in the window's pixels.
    const draw = useCallback(() => {
        if (!base.current || !knob.current) {
            return;
        }
        const style = base.current.style;
        base.current.classList.toggle("ui-stick-on", stick.active);
        style.left = stick.active ? `calc(${stick.centerX}px / var(--ui-scale))` : "";
        style.top = stick.active ? `calc(${stick.centerY}px / var(--ui-scale))` : "";
        const dx = stick.thumbX - stick.centerX;
        const dy = stick.thumbY - stick.centerY;
        knob.current.style.transform =
            `translate(calc(${dx}px / var(--ui-scale)), ` + `calc(${dy}px / var(--ui-scale)))`;
    }, [stick]);

    useEffect(() => {
        const letGo = () => {
            stick.clear();
            draw();
        };
        // Release only this finger: a later event may miss the zone once iOS
        // has dropped pointer capture (a HUD tap). Do not preventDefault.
        const onUp = (event: PointerEvent) => {
            stick.up(event.pointerId);
            draw();
        };
        const onHidden = () => {
            if (document.visibilityState !== "visible") {
                letGo();
            }
        };
        window.addEventListener("blur", letGo);
        window.addEventListener("pointerup", onUp);
        window.addEventListener("pointercancel", onUp);
        window.addEventListener("lostpointercapture", onUp);
        window.addEventListener("touchcancel", letGo);
        window.addEventListener("resize", letGo);
        window.addEventListener("orientationchange", letGo);
        document.addEventListener("visibilitychange", onHidden);
        return () => {
            window.removeEventListener("blur", letGo);
            window.removeEventListener("pointerup", onUp);
            window.removeEventListener("pointercancel", onUp);
            window.removeEventListener("lostpointercapture", onUp);
            window.removeEventListener("touchcancel", letGo);
            window.removeEventListener("resize", letGo);
            window.removeEventListener("orientationchange", letGo);
            document.removeEventListener("visibilitychange", onHidden);
            letGo();
        };
    }, [stick, draw]);

    return (
        <div className="ui-touch">
            <div
                className="ui-touch-zone"
                onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    stick.down(e.pointerId, e.clientX, e.clientY);
                    draw();
                }}
                onPointerMove={(e) => {
                    stick.move(e.pointerId, e.clientX, e.clientY);
                    draw();
                }}
                onPointerUp={(e) => {
                    stick.up(e.pointerId);
                    draw();
                }}
                onPointerCancel={(e) => {
                    stick.up(e.pointerId);
                    draw();
                }}
                onLostPointerCapture={(e) => {
                    stick.up(e.pointerId);
                    draw();
                }}
            />
            <div
                ref={base}
                className="ui-stick"
                style={{ "--stick": `${STICK_RADIUS}px` } as CSSProperties}
            >
                <div ref={knob} className="ui-stick-knob" />
            </div>
            <button
                data-silent
                className="ui-touch-pause"
                aria-label={t("canvas.pause")}
                onPointerDown={() => {
                    client.playClick();
                    client.pause();
                }}
            />
            <AbilityButton client={client} touch />
            <KitButtons client={client} touch />
            <div className="ui-touch-items">
                {inventory.map((slot, i) => (
                    <div key={i} className="ui-touch-item-place">
                        {slot && (
                            <InventoryItem
                                slot={slot}
                                index={i}
                                onUse={() => client.useItem(i)}
                                touch
                                disabled={overlay !== "none"}
                            />
                        )}
                    </div>
                ))}
            </div>
        </div>
    );
});
