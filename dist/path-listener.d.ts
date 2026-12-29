import { PathTestFunction, ObserverCallbackFunction, TosiTouchableType } from './xin-types';
/**
 * Return this from an observer callback to retire that observer.
 *
 * The only teardown form usable from INSIDE the callback, which makes it the
 * natural one for "stop when the thing I was updating is gone":
 *
 *     observe('app.thing', () => {
 *       if (!el.isConnected) return OBSERVER_SHOULD_BE_REMOVED
 *       ...
 *     })
 *
 * ⚠️ It was `observerShouldBeRemoved` and exported from THIS MODULE ONLY, so
 * it reached no entry point and no consumer could import it — the mechanism
 * was implemented, documented and unusable, and returning `undefined` instead
 * silently retired nothing (tosijs#45). Renamed to match the convention every
 * other exported constant here follows (TOSI_ACCESSOR, BOUND_CLASS,
 * TARGET_SIZE_DEFAULT) and wired into the entries. The rename is safe because
 * the `exports` map has no wildcard, so a deep import could never have
 * resolved it.
 */
export declare const OBSERVER_SHOULD_BE_REMOVED: unique symbol;
export declare const listeners: Listener[];
/** Counts rounds of updates, for work that need be done once in each. */
export declare const currentRound: () => number;
/**
 * The id-path touches a touch of `path` adds, when `path` names an array item
 * by index: `list[3].name` also touches `list[id=17].name` for each idPath a
 * list binding registered on `list`. touch() emits them, and an inbound
 * delta's echo suppressor (inbound.ts) must recognise them, so both ask this.
 * inbound.ts had a copy of these lines (#5393).
 *
 * The item is read with the index exactly as written: the path engine says
 * `list[01]` names no row (1.10.14), and both copies used to parseInt it into
 * row 1 and synthesize touches for a row nothing had changed.
 */
export declare const idPathTouchesFor: (path: string) => string[];
export declare const extendsPath: (prefix: string, path: string) => boolean;
/**
 * Does a write at `path` land on, under, or above `action`? Either way it
 * can replace the function (SEC-9). The agent surface's write gate and
 * enableDeclarativeBinding's two-way bindings both ask this.
 */
export declare const overlapsPath: (a: string, b: string) => boolean;
export declare class Listener {
    description: string;
    test: PathTestFunction;
    callback: ObserverCallbackFunction;
    constructor(test: string | RegExp | PathTestFunction, callback: ObserverCallbackFunction);
}
/**
 * Whether a notification drain is queued right now: a touch has been made and
 * its observers (bind()'s DOM updates included) have not run yet. Synchronous,
 * unlike `updates()`, so a caller can ask "is anything pending" without
 * waiting — the agent surface's `settled()` is the one that needs to.
 */
export declare const pendingUpdates: () => boolean;
export declare const updates: () => Promise<void>;
export declare const touch: (touchable: TosiTouchableType) => void;
export declare const observe: (test: string | RegExp | PathTestFunction, callback: ObserverCallbackFunction) => Listener;
export declare const stopFunction: (listener: Listener) => (() => void);
export declare const unobserve: (listener: Listener | (() => void)) => void;
export declare const removeListener: (listener: Listener) => boolean;
