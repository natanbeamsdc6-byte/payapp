import { describe, it, expect, vi } from "vitest";
import { createLookupController, DEFAULT_DEBOUNCE_MS, type LookupControllerOptions } from "./lookup-client";
import type { LookupResult } from "./paypal.server";

const found = (username: string): LookupResult => ({
  status: "found",
  username,
  name: `Name ${username}`,
  photoUrl: null,
  location: null,
  profileUrl: `https://www.paypal.com/paypalme/${username}`,
});

function make(opts: Partial<LookupControllerOptions> = {}) {
  const calls: string[] = [];
  const results: LookupResult[] = [];
  const errors: string[] = [];
  const controller = createLookupController({
    lookup: async (username) => {
      calls.push(username);
      return found(username);
    },
    onResult: (r) => results.push(r),
    onError: (m) => errors.push(m),
    debounceMs: 20,
    ...opts,
  });
  return { controller, calls, results, errors };
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("createLookupController", () => {
  it("debounces typing to one lookup with the normalised handle", async () => {
    const { controller, calls, results } = make();
    controller.setType("Vit");
    controller.setType("Vitez");
    controller.setType("VitezNatan");
    expect(calls).toEqual([]);
    await wait(60);
    expect(calls).toEqual(["VitezNatan"]);
    expect(results[0]).toMatchObject({ status: "found", name: "Name VitezNatan" });
  });

  it("does not re-check a handle it already checked", async () => {
    const { controller, calls } = make();
    controller.setType("abc");
    await wait(60);
    controller.setType("abc");
    await wait(60);
    expect(calls).toEqual(["abc"]);
  });

  it("submit checks right away, even the same handle", async () => {
    const { controller, calls } = make();
    controller.setType("abc");
    await wait(60);
    controller.submit("abc");
    expect(calls).toEqual(["abc", "abc"]);
  });

  it("reports invalid input without calling PayPal", async () => {
    const { controller, calls, errors } = make();
    controller.setType("john_doe");
    await wait(60);
    expect(calls).toEqual([]);
    expect(errors[0]).toBe("Use 1–20 letters or digits only — no spaces or symbols.");
  });

  it("accepts @name and pasted paypal.me links", async () => {
    const { controller, calls } = make();
    controller.setType("paypal.me/abc");
    await wait(60);
    controller.submit("@xyz");
    expect(calls).toEqual(["abc", "xyz"]);
  });

  it("keeps the newest answer when responses arrive out of order", async () => {
    const answers: Record<string, LookupResult> = {
      slow: { status: "not_found", username: "slow" },
      fast: found("fast"),
    };
    const { controller, results } = make({
      lookup: async (username) => {
        await wait(username === "slow" ? 80 : 5);
        return answers[username] ?? found(username);
      },
    });
    controller.submit("slow");
    controller.submit("fast");
    await wait(150);
    expect(results).toEqual([found("fast")]);
  });

  it("turns a rejected lookup into an error result", async () => {
    const { controller, results } = make({
      lookup: async () => {
        throw new Error("network down");
      },
    });
    controller.submit("abc");
    await wait(20);
    expect(results[0]).toEqual({ status: "error", username: "abc" });
  });

  it("cancels a pending lookup on dispose", async () => {
    const { controller, calls } = make();
    controller.setType("abc");
    controller.dispose();
    await wait(60);
    expect(calls).toEqual([]);
  });

  it("waits 600ms by default", () => expect(DEFAULT_DEBOUNCE_MS).toBe(600));
});
