import { afterEach, describe, expect, it, vi } from "vitest";
import { requestDeadline } from "./compat";

afterEach(() => vi.useRealTimers());

describe("portable account request deadlines", () => {
  it("aborts a request at its deadline without AbortSignal.timeout", () => {
    vi.useFakeTimers();
    const deadline = requestDeadline(16_000);
    vi.advanceTimersByTime(15_999);
    expect(deadline.signal.aborted).toBe(false);
    vi.advanceTimersByTime(1);
    expect(deadline.signal.aborted).toBe(true);
    deadline.dispose();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("disposes completed-request timers without aborting a completed signal", () => {
    vi.useFakeTimers();
    const deadline = requestDeadline(30_000);
    deadline.dispose();
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(30_000);
    expect(deadline.signal.aborted).toBe(false);
  });
});
