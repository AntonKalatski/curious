// Checks that the code follows docs/code-style.md. Not needed to use the skill, only to work on it:
//   npm install       once, downloads ESLint into node_modules/
//   npm run lint      reports what breaks the style
//   npm run lint:fix  also repairs what can be repaired automatically (braces, indents)
import stylistic from '@stylistic/eslint-plugin';

// Names that exist without an import, per place where the code runs.
const NODE_GLOBALS = ['process', 'console', 'Buffer', 'URL', 'setTimeout', 'clearTimeout'];
const BROWSER_GLOBALS = [
    'document', 'window', 'navigator', 'location', 'localStorage', 'globalThis', 'console', 'fetch',
    'EventSource', 'ResizeObserver', 'Node', 'setTimeout', 'clearTimeout',
];

function readonlyGlobals(names)
{
    return Object.fromEntries(names.map(name => [name, 'readonly']));
}

// A condition has at most two operands. Only a fallback chain (a || b || c, a ?? b ?? c) may be longer.
const LONG_CONDITION = 'Keep a condition to two operands: give the longer one a name or return early.';

const rules = {
    // Braces and blocks (rules 1-4)
    '@stylistic/brace-style': ['error', 'allman', { allowSingleLine: false }],
    'curly': ['error', 'all'],
    '@stylistic/max-statements-per-line': ['error', { max: 1 }],
    '@stylistic/indent': ['error', 4, { SwitchCase: 1 }],

    // Conditions (rules 5-7)
    'no-restricted-syntax': [
        'error',
        { selector: 'LogicalExpression[operator="&&"] > LogicalExpression', message: LONG_CONDITION },
        { selector: 'LogicalExpression > LogicalExpression[operator="&&"]', message: LONG_CONDITION },
    ],
    'no-unused-expressions': 'error',
    'no-nested-ternary': 'error',

    // Functions and names (rules 9-14)
    'func-style': ['error', 'declaration'],
    'id-length': ['error', { min: 2, exceptions: ['x', 'y', 't'], properties: 'never' }],
    'one-var': ['error', 'never'],
    'prefer-const': 'error',
    'no-var': 'error',

    // Files and comments (rule 17)
    '@stylistic/max-len': ['error', { code: 125, ignoreStrings: true, ignoreTemplateLiterals: true, ignoreUrls: true }],

    // Plain mistakes
    'no-undef': 'error',
    'no-unused-vars': 'error',
    'eqeqeq': ['error', 'always', { null: 'ignore' }],
    '@stylistic/semi': ['error', 'always'],
    '@stylistic/quotes': ['error', 'single', { avoidEscape: true }],
};

export default [
    {
        // Someone else's code, kept as it is.
        ignores: ['**/vendor/**', '**/node_modules/**'],
    },
    {
        files: ['**/*.mjs'],
        plugins: { '@stylistic': stylistic },
        languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: readonlyGlobals(NODE_GLOBALS) },
        rules,
    },
    {
        files: ['skills/curious/assets/viewer/**/*.js'],
        plugins: { '@stylistic': stylistic },
        languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: readonlyGlobals(BROWSER_GLOBALS) },
        rules,
    },
];
