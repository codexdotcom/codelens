// src/__tests__/validation.test.ts
import { codeReviewSchema, sanitizeCode } from "@/lib/validation";

describe("codeReviewSchema", () => {
  it("accepts valid input", () => {
    const input = {
      code: "print('hello')",
      language: "python",
      difficulty: "beginner",
    };
    const result = codeReviewSchema.parse(input);
    expect(result.code).toBe("print('hello')");
    expect(result.language).toBe("python");
    expect(result.difficulty).toBe("beginner");
  });

  it("accepts all supported languages", () => {
    for (const lang of ["python", "javascript", "java"]) {
      const input = { code: "x = 1", language: lang, difficulty: "beginner" };
      expect(() => codeReviewSchema.parse(input)).not.toThrow();
    }
  });

  it("accepts both difficulty levels", () => {
    for (const diff of ["beginner", "advanced"]) {
      const input = { code: "x = 1", language: "python", difficulty: diff };
      expect(() => codeReviewSchema.parse(input)).not.toThrow();
    }
  });

  it("rejects empty code", () => {
    const input = { code: "", language: "python", difficulty: "beginner" };
    expect(() => codeReviewSchema.parse(input)).toThrow();
  });

  it("rejects whitespace-only code", () => {
    const input = { code: "   ", language: "python", difficulty: "beginner" };
    expect(() => codeReviewSchema.parse(input)).toThrow();
  });

  it("rejects unsupported language", () => {
    const input = { code: "x = 1", language: "rust", difficulty: "beginner" };
    expect(() => codeReviewSchema.parse(input)).toThrow();
  });

  it("rejects invalid difficulty", () => {
    const input = { code: "x = 1", language: "python", difficulty: "expert" };
    expect(() => codeReviewSchema.parse(input)).toThrow();
  });

  it("rejects extra fields (strict mode)", () => {
    const input = {
      code: "x = 1",
      language: "python",
      difficulty: "beginner",
      maliciousField: "DROP TABLE users",
    };
    expect(() => codeReviewSchema.parse(input)).toThrow();
  });

  it("rejects non-string code", () => {
    const input = { code: 12345, language: "python", difficulty: "beginner" };
    expect(() => codeReviewSchema.parse(input)).toThrow();
  });

  it("rejects code exceeding max length", () => {
    const input = {
      code: "x".repeat(20000),
      language: "python",
      difficulty: "beginner",
    };
    expect(() => codeReviewSchema.parse(input)).toThrow();
  });

  it("trims whitespace from code", () => {
    const input = {
      code: "  print('hello')  ",
      language: "python",
      difficulty: "beginner",
    };
    const result = codeReviewSchema.parse(input);
    expect(result.code).toBe("print('hello')");
  });
});

describe("sanitizeCode", () => {
  it("removes null bytes", () => {
    expect(sanitizeCode("hello\0world")).toBe("helloworld");
  });

  it("removes control characters", () => {
    expect(sanitizeCode("hello\x01\x02\x03world")).toBe("helloworld");
  });

  it("preserves newlines and tabs", () => {
    expect(sanitizeCode("line1\n\tline2")).toBe("line1\n\tline2");
  });

  it("preserves carriage returns", () => {
    expect(sanitizeCode("line1\r\nline2")).toBe("line1\r\nline2");
  });

  it("handles empty string", () => {
    expect(sanitizeCode("")).toBe("");
  });

  it("preserves normal code", () => {
    const code = `def hello():\n    print("Hello, World!")\n    return 42`;
    expect(sanitizeCode(code)).toBe(code);
  });
});