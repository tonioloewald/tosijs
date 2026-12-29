export declare const findRoot: (roots: Iterable<string>, path: string) => string | undefined;
/** The path a proxy or a string handed to share() or sync() names. */
export declare const rootPath: (proxy: any, caller: string) => string;
export declare const inboundTracker: () => {
    isInbound: (path: string) => boolean;
    apply(path: string, value: any): void;
};
