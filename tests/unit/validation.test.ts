import { describe, expect, it } from "vitest";
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  PROJECT_DESCRIPTION_MAX_LENGTH,
  PROJECT_NAME_MAX_LENGTH,
  validateEmail,
  validateNewPassword,
  validateProjectInput,
} from "../../src/lib/auth/validation";

describe("validateEmail", () => {
  it("trims and lowercases a valid address", () => {
    expect(validateEmail("  Person@Example.COM ")).toEqual({
      ok: true,
      value: "person@example.com",
    });
  });

  it.each([
    "",
    "   ",
    "plain",
    "no-at.example.com",
    "missing@tld",
    "two@@example.com",
    "spa ce@example.com",
    `${"a".repeat(250)}@example.com`,
  ])("rejects %j", (input) => {
    expect(validateEmail(input).ok).toBe(false);
  });

  it.each([null, undefined, 42, {}, ["a@b.co"]])(
    "rejects non-string input %j",
    (input) => {
      expect(validateEmail(input).ok).toBe(false);
    },
  );
});

describe("validateNewPassword", () => {
  it("accepts a password at the minimum length", () => {
    const password = "a".repeat(PASSWORD_MIN_LENGTH);
    expect(validateNewPassword(password)).toEqual({ ok: true, value: password });
  });

  it("does not trim or alter the password", () => {
    expect(validateNewPassword("  spaced out  ")).toEqual({
      ok: true,
      value: "  spaced out  ",
    });
  });

  it("rejects passwords shorter than the minimum", () => {
    expect(validateNewPassword("a".repeat(PASSWORD_MIN_LENGTH - 1)).ok).toBe(false);
  });

  it("accepts a password at the maximum byte length", () => {
    expect(validateNewPassword("a".repeat(PASSWORD_MAX_LENGTH)).ok).toBe(true);
  });

  it("rejects passwords over the maximum byte length", () => {
    expect(validateNewPassword("a".repeat(PASSWORD_MAX_LENGTH + 1)).ok).toBe(false);
  });

  it("counts bytes, not characters, for multi-byte text", () => {
    // 37 two-byte characters = 74 bytes, over the 72-byte limit.
    expect(validateNewPassword("é".repeat(37)).ok).toBe(false);
    expect(validateNewPassword("é".repeat(36)).ok).toBe(true);
  });

  it.each([null, undefined, 12345678, {}])("rejects non-string %j", (input) => {
    expect(validateNewPassword(input).ok).toBe(false);
  });
});

describe("validateProjectInput", () => {
  it("trims the name and keeps a trimmed description", () => {
    expect(validateProjectInput("  My site  ", "  A blog  ")).toEqual({
      ok: true,
      value: { name: "My site", description: "A blog" },
    });
  });

  it.each([[""], ["   "], [null], [undefined], [42]])(
    "rejects a missing or blank name: %j",
    (name) => {
      expect(validateProjectInput(name, "x").ok).toBe(false);
    },
  );

  it("accepts a name at the maximum length and rejects one over it", () => {
    expect(validateProjectInput("n".repeat(PROJECT_NAME_MAX_LENGTH), "").ok).toBe(true);
    expect(validateProjectInput("n".repeat(PROJECT_NAME_MAX_LENGTH + 1), "").ok).toBe(
      false,
    );
  });

  it.each([[""], ["   "], [null], [undefined]])(
    "stores an empty description as null: %j",
    (description) => {
      expect(validateProjectInput("Name", description)).toEqual({
        ok: true,
        value: { name: "Name", description: null },
      });
    },
  );

  it("accepts a description at the maximum length and rejects one over it", () => {
    expect(
      validateProjectInput("Name", "d".repeat(PROJECT_DESCRIPTION_MAX_LENGTH)).ok,
    ).toBe(true);
    expect(
      validateProjectInput("Name", "d".repeat(PROJECT_DESCRIPTION_MAX_LENGTH + 1)).ok,
    ).toBe(false);
  });

  it("rejects a non-text description", () => {
    expect(validateProjectInput("Name", 123).ok).toBe(false);
  });

  it("keeps the limits in step with the database constraints", () => {
    // projects_name_length: 1..120, projects_description_length: <= 2000.
    expect(PROJECT_NAME_MAX_LENGTH).toBe(120);
    expect(PROJECT_DESCRIPTION_MAX_LENGTH).toBe(2000);
  });
});
