import { TosiObject, TosiBinding, TosiEventHandler, TakeDescriptor, Unboxed } from './xin-types';
/**
 * The class tosijs stamps on every data-bound element. Dispatch enumerates
 * bound elements with `document.getElementsByClassName(BOUND_CLASS)`. Exported
 * so integrations reference the symbol instead of hardcoding the literal (which
 * is why the `-xin-data` → `-tosi-data` rename in 1.7.4 was "breaking" only for
 * code that hardcoded it). Prefer binding your own class for styling; use this
 * to *find* bound elements.
 */
export declare const BOUND_CLASS = "-tosi-data";
/** CSS selector form of {@link BOUND_CLASS} (`.-tosi-data`). */
export declare const BOUND_SELECTOR = ".-tosi-data";
/**
 * Every bound element in a subtree, `root` included if it is bound: a row whose
 * own element carries the binding, a node bound while detached and inserted
 * later. A snapshot, so a caller may change the DOM as it goes.
 */
export declare const boundElementsIn: (root: Element) => Element[];
export declare const XIN_PATH: unique symbol;
export declare const XIN_VALUE: unique symbol;
export declare const XIN_OBSERVE = "xinObserve";
export declare const XIN_BIND = "xinBind";
export declare const XIN_ON = "xinOn";
export declare const TOSI_ACCESSOR: unique symbol;
export declare const TAKE_DESCRIPTOR: unique symbol;
/**
 * A `.tosi.as()` result, which binds wherever a proxy does. bind.ts and
 * elements.ts asked this in four places, each written out by hand.
 */
export declare const isTake: (x: any) => x is TakeDescriptor;
/** Something elements.ts binds rather than assigns: a proxy, or a take. */
export declare const isBindable: (x: any) => boolean;
/**
 * The object that owns `key`, from `from` up its prototype chain, stopping
 * before `stop` (Component.prototype, for a question about what a subclass
 * declared); and the descriptor found there. Component asked this in four
 * hand-written loops and elements.ts in a fifth, differing only in where each
 * started and stopped.
 */
export declare const descriptorOwner: (from: object | null, key: PropertyKey, stop?: object | null) => object | undefined;
export declare const nearestDescriptor: (from: object | null, key: PropertyKey, stop?: object | null) => PropertyDescriptor | undefined;
export declare const LIST_BINDING_REF: unique symbol;
export declare const LIST_INSTANCE_REF: unique symbol;
/**
 * The list row `element` belongs to: the nearest element, from `element` up,
 * that a list binding stamped with its item, and that item. It lives here and
 * not in list-binding.ts because the DOM-free state layer asks it too
 * (`listFind(element)` in xin.ts, which had a copy of this loop); it only
 * reads a symbol and walks `parentElement`.
 */
export declare const getListInstance: (element: Element) => {
    element: Element;
    item: any;
} | undefined;
/** The item path of each row a list binding made: `list[id=a]`, or `list[2]`. */
export declare const rowPaths: WeakMap<Element, string>;
/** The item path of the list row `element` is in, if it is in one. */
export declare const rowPathOf: (element: Element) => string | undefined;
/**
 * Register an idPath for an array path. Called by ListBinding when a list
 * binding with an idPath is created.
 *
 * It stays registered when that list leaves the page, on purpose (#4242). A
 * detail view bound to `rows[id=b].name` outlives the list it was opened from,
 * and hears a write to `rows[1].name` only through this. What is kept is a
 * string per array path, never an element.
 */
export declare function registerArrayIdPath(arrayPath: string, idPath: string): void;
/**
 * Get all registered idPaths for an array path.
 */
export declare function getArrayIdPaths(arrayPath: string): Set<string> | undefined;
/**
 * Where a deprecation warning sends its reader: the rename table in
 * Migration.md. The warning names what is deprecated and what to write
 * instead; the reasons are on the page, so they are not shipped in every
 * bundle (#4285). `bun run build` fails if this page or anchor stops existing
 * (`checkInternalLinks` in bin/site.ts).
 */
export declare const RENAMES_DOCS = "https://tosijs.net/Migration/#deprecated-but-still-working";
/**
 * Emit a deprecation warning once per unique key.
 */
export declare function warnDeprecated(key: string, message: string): void;
/**
 * Reset deprecation warnings (for testing only).
 */
export declare function _resetDeprecationWarnings(): void;
/**
 * Wraps a function to emit a deprecation warning once on first call.
 */
export declare function deprecated<T extends (...args: any[]) => any>(fn: T, message: string): T;
/**
 * Get the path of a xin or boxed proxy.
 * Returns undefined for non-proxy values.
 */
export declare const tosiPath: (x: any) => string | undefined;
/**
 * Get the underlying value of a xin or boxed proxy.
 * Passes through non-proxy values unchanged.
 */
export declare function tosiValue<T>(x: T): Unboxed<T>;
/**
 * Get the accessor object from a boxed proxy via the TOSI_ACCESSOR symbol.
 * Guaranteed collision-free — works even if your data has a 'tosi' property.
 * Returns undefined for non-proxy values.
 */
export declare function tosiAccessor(x: any): any | undefined;
/**
 * Set the value of a boxed proxy (replaces the entire value at that path).
 * Useful for replacing arrays or objects.
 */
export declare function tosiSetValue<T>(proxy: any, value: T): void;
/** @deprecated Use tosiPath instead */
export declare const xinPath: (x: any) => string | undefined;
/** @deprecated Use tosiValue instead */
export declare const xinValue: typeof tosiValue;
export interface DataBinding<T extends Element = Element> {
    path: string;
    binding: TosiBinding<T>;
    options?: TosiObject;
    /**
     * A take() transform rides the entry as DATA — not hidden in a closure —
     * so row instantiation can clone it (cloneWithBindings deep-clones
     * entries) and rewrite its relative paths per row, exactly like `path`.
     * The closure version captured the template's `^.` paths forever and
     * shared one change-detection cache across every cloned row (one row's
     * update suppressed its siblings'). `lastInputs` is that cache, riding
     * the same per-element metadata: one bindTake call = one element's take
     * object, and each cloned row gets its own via the deep clone.
     */
    take?: {
        paths: string[];
        transform: (...inputs: any[]) => any;
        lastInputs?: any[];
        /** the round of updates in which it last ran for a change below an input */
        round?: number;
    };
}
export type DataBindings = DataBinding[];
/**
 * `path` with the prefix `from` swapped for `to`: `^.name` resolved against a
 * row, or a row's `list[2].name` moved to `list[1]` (#5620). A `from` ending
 * in `]` cannot match a longer index (`list[2]` is not a prefix of `list[20]`)
 */
export declare const repoint: (path: string, from: string, to: string) => string;
/**
 * Point a binding at a row: its own path, and every path of its take(), which
 * may be relative when the binding's own is not. Idempotent.
 */
export declare const pointBinding: (dataBinding: DataBinding, itemPath: string, from?: string) => void;
/**
 * Apply one data binding to an element: plain bindings get the value at
 * `path`; take bindings read ALL their input paths, memo them per element,
 * and hand toDOM the TRANSFORMED value. Both dispatchers (touchElement and
 * list instantiation) route through here so take semantics can't drift.
 */
export declare const applyDataBinding: (element: Element, dataBinding: DataBinding, path: string) => void;
export interface TosiEventBindings {
    [eventType: string]: Set<TosiEventHandler>;
}
export declare const elementToHandlers: WeakMap<Element, TosiEventBindings>;
export declare const elementToBindings: WeakMap<Element, DataBindings>;
export declare const anyInlineContracts: () => boolean;
export declare const setElementContract: (element: Element, schema: Record<string, any>) => void;
export declare const elementContract: (element: Element) => Record<string, any> | undefined;
interface ElementMetadata {
    eventBindings?: TosiEventBindings;
    dataBindings?: DataBindings;
}
export declare const getElementBindings: (element: Element) => ElementMetadata;
export declare const cloneWithBindings: (element: Node) => Node;
export {};
