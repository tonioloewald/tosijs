import { PathStep } from './by-path';
export interface Resolved {
    steps: PathStep[];
    value: any;
}
/**
 * Walk `path` from `root` exactly as `getByPath` does (it IS getByPath,
 * recording its steps: a second parser is how 1.10.14's canonicaliser came
 * to accept a path the engine refuses), then name the segments it did not
 * reach, so every segment has one step. Throws what getByPath throws.
 */
export declare const resolvePath: (root: any, path: string) => Resolved;
/** resolve against live state, as the engine reads it. Throws what it throws */
export declare const resolveLive: (path: string) => Resolved;
/**
 * How far into `q` is the place `p` names? The number of q's steps that
 * reach it, if q is p or inside it; undefined if q is not; null if it cannot
 * tell. Every relation the gates ask is one or two of these:
 * at-or-below is a number, the same place is `q.length`, and two paths
 * overlap (a write to one touches the other) unless both directions say no.
 */
export declare const reach: (q: PathStep[], p: PathStep[]) => number | null | undefined;
/**
 * The steps a WRITE to a resolved path changes. A write to an array's
 * `length` rewrites the array (truncating it removes rows, and whatever the
 * rows held), so it is judged as a write to the array itself.
 */
export declare const writeSteps: (steps: PathStep[]) => PathStep[];
/** q is p, or inside it (cannot tell: no) */
export declare const atOrBelow: (q: PathStep[], p: PathStep[]) => boolean;
/** q is the same place as p, or it cannot tell */
export declare const sameOrUnsure: (q: PathStep[], p: PathStep[]) => boolean;
/** a write to q would touch p, or it cannot tell (the refusing answer) */
export declare const overlaps: (q: PathStep[], p: PathStep[]) => boolean;
/**
 * The secrets known for one operation, resolved against state as it is now.
 * Built per operation (see `agent.ts`), never kept: kept, it is the filed
 * spelling problem again with a different key.
 */
export interface SecretIndex {
    /** container -> keys of secret places in it */
    places: Map<any, Set<string>>;
    /** containers held AT a secret place: everything inside one is secret */
    values: Set<any>;
    /**
     * container -> the keys below it that lead to a secret, relative to it,
     * each distinct one kept once. A secret below a row is a secret of EVERY
     * row: the array carries the rest with ANY_ROW at its head, and each row
     * object carries it too, so the field is withheld wherever that row object
     * turns up (another array, a `selected` field: the 1.10.15 review's M3),
     * in rows a virtual list has not rendered, and in rows that moved. An
     * index into a nested list is ANY_ROW as well (m2).
     */
    rests: Map<any, Map<string, string[]>>;
}
export declare const emptySecretIndex: () => SecretIndex;
/**
 * Add one learned secret (in its own spelling) to an index. A spelling the
 * engine refuses (an unsafe segment) names nothing it will read either, so
 * there is nothing for it to protect.
 */
export declare const indexSecret: (index: SecretIndex, path: string) => void;
/**
 * What a resolved path is to the secrets: `true` if its place, or a place
 * above it, is secret; otherwise the rests still to match inside its value
 * (keys below it that lead to a secret, from the rows it is inside).
 */
export declare const secretState: (query: Resolved, index: SecretIndex) => true | string[][];
/** does a live value hold a secret anywhere inside it? (cycles are skipped) */
export declare const holdsInside: (live: any, carried: string[][], index: SecretIndex, seen?: Set<any>) => boolean;
/**
 * The value at a resolved path as it may leave the surface: the sentinel if
 * the place is secret, otherwise the serialized value with every secret
 * inside it replaced.
 */
export declare const redactedValue: (query: Resolved, index: SecretIndex, serialize: (value: any) => any, sentinel: string) => any;
/**
 * Does this path use a `[field=value]` selector whose field is (or is inside)
 * a secret of that array's rows? Such a selector answers whether a guess is
 * right: `cards[pin=0917]` returns a row only when the PIN is 0917, so ten
 * thousand reads recover a four-digit PIN (1.10.14 review, M2). Whatever the
 * value, the spelling is refused.
 */
export declare const selectsBySecret: (query: Resolved, index: SecretIndex) => boolean;
/**
 * Apply a write to a copy of `rootValue`, with the segments of `path` after
 * its first `skip` (the ones below the copied root), in the engine's own
 * parse. Not by writing the rest of the path back out as text: that is what
 * let the 1.10.14 canonicaliser accept a path the engine refuses.
 */
export declare const proposeWrite: (rootValue: any, path: string, skip: number, value: any) => any;
