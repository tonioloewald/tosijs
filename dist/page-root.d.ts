/**
 * `<body>`, or `<html>` while a script in `<head>` runs before `<body>` is
 * parsed: `document.body` is null there (#3511, #6071). `<html>` contains it,
 * so listeners and observers hung on either hear the page, and a style read
 * from either is a style of the page.
 */
export declare const pageRoot: () => HTMLElement;
