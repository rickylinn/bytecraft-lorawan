import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["**/dist/", "playwright-report/", "test-results/", "coverage/"] },
  ...tseslint.configs.recommended,
);
