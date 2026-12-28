import type * as TS from 'typescript';
/** A place where a box is used as if it were its value. */
export interface BoxMistake {
    /** the file, as the program names it */
    file: string;
    /** 1-based, as editors and tsc print them */
    line: number;
    column: number;
    /** where the box is in the file's text */
    start: number;
    end: number;
    /** what is wrong and what to write instead */
    message: string;
}
/**
 * Finds the places in a program where a box is used as if it were its value.
 * `ts` is the TypeScript the program was made with.
 */
export declare function checkBoxes(ts: typeof TS, program: TS.Program, files?: readonly TS.SourceFile[]): BoxMistake[];
/**
 * The ESLint plugin: one rule, `no-bare-box`. Not a default export, because the
 * package's types are read as CommonJS under `nodenext`, where a default import
 * is the whole module and `plugins: { tosijs }` doesn't compile.
 */
export declare const tosijs: {
    meta: {
        name: string;
        version: string;
    };
    rules: {
        'no-bare-box': {
            meta: {
                type: "problem";
                docs: {
                    description: string;
                    url: string;
                };
                schema: never[];
            };
            create(context: any): {
                Program(): void;
            };
        };
    };
};
