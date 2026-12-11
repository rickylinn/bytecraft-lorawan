import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "**/dist/",
      "packages/chirpstack-client/src/generated/",
      "playwright-report/",
      "test-results/",
      "coverage/",
      // Codec scripts ChirpStack runs; ByteCraft never executes them.
      "infra/chirpstack/fixture-catalog/",
    ],
  },
  ...tseslint.configs.recommended,
);
