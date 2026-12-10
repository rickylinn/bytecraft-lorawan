import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "**/dist/",
      "packages/chirpstack-client/src/generated/",
      "playwright-report/",
      "test-results/",
      "coverage/",
    ],
  },
  ...tseslint.configs.recommended,
);
