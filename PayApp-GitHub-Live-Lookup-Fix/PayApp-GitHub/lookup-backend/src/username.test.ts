import { describe, it, expect } from "vitest";
import { usernameSchema } from "./username";

describe("usernameSchema", () => {
  it("accepts 1-20 alphanumerics", () => expect(usernameSchema.parse("JohnDoe42")).toBe("JohnDoe42"));
  it("strips @ and paypal.me prefix", () => expect(usernameSchema.parse("paypal.me/abc")).toBe("abc"));
  it("strips @ prefix", () => expect(usernameSchema.parse("@abc")).toBe("abc"));
  it("rejects 21 chars", () => expect(usernameSchema.safeParse("a".repeat(21)).success).toBe(false));
  it("rejects symbols", () => expect(usernameSchema.safeParse("john_doe").success).toBe(false));
});
