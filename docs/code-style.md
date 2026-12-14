# Curious: code style

The JavaScript here is written to be read by people who know C# or C better than JavaScript. The rules below hold for every `.js` and `.mjs` file of the project. The bundled `vendor/highlight.js` is someone else's code and is left as it is.

## Braces and blocks

1. Put the opening brace of a block on its own line: functions, classes, methods, `if`, `else`, `for`, `while`, `switch`, `try`, `catch`, and arrow functions with a body.
2. Give every `if`, `else`, `for` and `while` a block in braces, even for one statement.
3. Write one statement per line.
4. Indent with 4 spaces.

```js
function isFile(file)
{
    if (!file || !fs.existsSync(file))
    {
        return false;
    }
    return fs.statSync(file).isFile();
}

steps.forEach((step, index) =>
{
    checkStep(step, index);
});
```

One exception comes from the language. An object or array literal is data, not a block, and its brace stays on the line where the value starts. After `return` this is required: JavaScript ends a statement at a line break after `return`, so a brace on the next line would return nothing.

```js
return {
    path: module.path,
    files: module.texts.length,
};
```

## Conditions

5. Keep a condition to two operands. Give a longer one a name, or split it into early returns.
6. Do not use `&&` or `||` to run code. Write `if`.
7. Do not nest `? :`. Write `if`, a `switch`, or a small function.
8. An optional piece of a page is written as `condition ? create(...) : null`; `create` skips `null`.

```js
const isLineNumber = Number.isInteger(line) && line >= 1;
if (!isLineNumber || line > lineCount)
{
    return;
}
```

A fallback chain that picks the first value present, such as `entry.title || entry.name || id`, is fine.

## Functions and names

9. Declare a function with `function name()`. Use an arrow function only as a short callback passed to another function.
10. When a group of functions shares state, make it a class with fields and methods instead of functions closed over local variables.
11. Name things with whole words: `response`, not `res`; `index`, not `i`. Single letters are for coordinates (`x`, `y`).
12. Start a boolean with `is`, `has` or `can`.
13. Give a number or string with a meaning a named constant at the top of the file.
14. Declare one variable per line, `const` unless it is reassigned.

## Files and comments

15. One file has one job, said in the comment on its first lines.
16. Write comments in English. A comment says why, or what a piece is for; it does not repeat the code.
17. Keep lines under about 125 characters.

## Checking the style

ESLint checks most of the rules above: braces, blocks, indents, long conditions, nested `? :`, function declarations, short names, line length. The rules are in `eslint.config.mjs`.

```bash
npm install
```

```bash
npm run lint
```

`npm install` is needed once; it downloads ESLint into `node_modules/` (about 16 MB), which is not part of the repository. `npm run lint:fix` also repairs what can be repaired automatically, such as braces and indents. None of this is needed to use the skill: the skill itself has no dependencies.

## Why not the usual JavaScript style

Most JavaScript style guides and the Prettier formatter put the opening brace on the same line, and Prettier cannot be configured otherwise. The style above is the Allman style, which ESLint supports through the ESLint Stylistic plugin.
