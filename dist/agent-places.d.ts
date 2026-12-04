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
    /** containers some secret's walk passes through: a read of one descends */
    through: Set<any>;
    /**
     * array -> the keys below one of its elements that lead to a secret. The
     * same keys under EVERY element are secret: a password column is a
     * password in every row, including rows a virtual list has not rendered
     * and rows that moved since the binding was learned. (1.10.13 had this rule
     * for arrays with an idPath, as a containment for spellings it could not
     * resolve; by identity it needs no condition.) Each distinct rest is kept
     * once: every row of a list teaches the same one, and 800 copies made
     * redacting an 800-row list quadratic.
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
 * What a resolved path is to the secrets, in one pass: `true` if its place,
 * or a place above it, is secret; `false` if its value holds none; otherwise
 * the rests still to match inside its value (it holds a secret somewhere
 * below, and those are the keys of the ones it is already inside a row of).
 */
export declare const secretState: (query: Resolved, index: SecretIndex) => boolean | string[][];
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
