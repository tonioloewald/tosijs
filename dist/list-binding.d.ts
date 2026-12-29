import { LIST_BINDING_REF, getListInstance } from './metadata';
import { TosiObject, ListBindingOptions } from './xin-types';
export declare const NON_VIRTUAL_WARN_THRESHOLD = 10;
export declare class ListBinding {
    boundElement: Element;
    listTop: HTMLElement | Comment;
    listBottom: HTMLElement | Comment;
    isNamespaced: boolean;
    templates: Element[];
    options: ListBindingOptions;
    itemToElement: WeakMap<TosiObject, Element[]>;
    private idToElement;
    array: any[];
    private _filteredCache?;
    private readonly _update?;
    private _resizeObserver?;
    private _previousSlice?;
    private _warnedNonVirtual;
    private _layout?;
    private _measuredSum;
    private _measuredRows;
    private _measuredWidth;
    private _measuredLength;
    private _relayoutDepth;
    constructor(boundElement: Element, value: any[], options?: ListBindingOptions);
    /** Whether the page scrolls the list, and not the list itself. */
    get _inWindow(): boolean;
    /**
     * What a virtual list is seen through: how tall that is, how far into the
     * list it is scrolled, and how many columns fit. Asked afresh each time, so
     * a list that had no size gets the right rows once it has one.
     */
    _viewport(): {
        height: number;
        scrollTop: number;
        columns: number;
    };
    /**
     * The window keeps whatever listens to it, so a window-scrolled list listens
     * only while it is in the document (#4242): it, its element and its array
     * used to outlive it. Nothing has to call a teardown. Leaving the document
     * changes the element's size to nothing, so the ResizeObserver calls
     * `_update`, which lets go; coming back calls update(), which takes hold.
     * (Adding a listener that is already there does nothing.)
     */
    private _followWindow;
    filteredArray(): any[];
    private visibleSlice;
    private needle?;
    filter: (...args: any[]) => void;
    update(array?: any[], isSlice?: boolean): void;
    private _rowEstimate;
    private _builtRows;
    private _findAnchor;
    private _layoutVariable;
    /**
     * Where a row starts, in the list's scroll coordinates, and its height, for
     * scrollListItemIntoView. Exact for fixed heights; for variable ones,
     * measured if the row is built and estimated from the current layout if not,
     * and `built` is false.
     */
    _rowPosition(row: number): {
        top: number;
        height: number;
        built: boolean;
    };
}
interface ListBoundElement extends Element {
    [LIST_BINDING_REF]?: ListBinding;
}
export declare const getListBinding: (boundElement: ListBoundElement, value?: any[], options?: ListBindingOptions) => ListBinding | undefined;
export { getListInstance };
export declare const getListItem: (element: Element) => any;
export declare const deleteListItem: (element: Element) => boolean;
export declare const scrollListItemIntoView: (element: Element, item: any, options?: {
    position?: "start" | "middle" | "end" | "nearest";
    behavior?: ScrollBehavior;
}) => boolean;
