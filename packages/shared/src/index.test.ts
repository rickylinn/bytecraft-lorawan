import { expect, test } from "vitest";
import { newPassword, passwordReset } from "./index.js";

test("passwords follow ChirpStack v4.20.2's 8 to 128 byte rule", () => {
  expect(newPassword.safeParse("seven77").success).toBe(false);
  expect(newPassword.safeParse("eight888").success).toBe(true);
  expect(newPassword.safeParse("x".repeat(128)).success).toBe(true);
  expect(newPassword.safeParse("x".repeat(129)).success).toBe(false);
  // Bytes, not characters: 43 three-byte characters exceed 128 bytes.
  expect(newPassword.safeParse("€".repeat(42)).success).toBe(true);
  expect(newPassword.safeParse("€".repeat(43)).success).toBe(false);
  expect(newPassword.safeParse("ü".repeat(4)).success).toBe(true);
  expect(
    passwordReset.safeParse({ password: "long enough", extra: 1 }).success,
  ).toBe(false);
});
