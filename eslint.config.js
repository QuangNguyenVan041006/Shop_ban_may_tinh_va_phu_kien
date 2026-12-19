import js from "@eslint/js";
import globals from "globals";
import hooks from "eslint-plugin-react-hooks";
const jsxScope = {
  rules: {
    uses: {
      create(context) {
        return {
          JSXOpeningElement(node) {
            let name = node.name;
            while (name.type === "JSXMemberExpression") name = name.object;
            if (name.type === "JSXIdentifier" && /^[A-Z]/.test(name.name))
              context.sourceCode.markVariableAsUsed(name.name, node);
            context.sourceCode.markVariableAsUsed("React", node);
          },
        };
      },
    },
  },
};
export default [
  {
    ignores: [
      "node_modules/**",
      "dist/**",
      ".backend-data/**",
      ".git/**",
      "coverage/**",
      "test-results/**",
      "playwright-report/**",
      "public/**",
      "docs/**",
    ],
  },
  js.configs.recommended,
  {
    files: ["**/*.js", "**/*.mjs", "**/*.jsx"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      globals: { ...globals.node, ...globals.browser },
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    plugins: { "jsx-scope": jsxScope, "react-hooks": hooks },
    rules: {
      "jsx-scope/uses": "error",
      "react-hooks/rules-of-hooks": "error",
      "no-unused-vars": [
        "error",
        { args: "none", caughtErrors: "none", ignoreRestSiblings: true },
      ],
      "no-empty": ["error", { allowEmptyCatch: true }],
    },
  },
];
