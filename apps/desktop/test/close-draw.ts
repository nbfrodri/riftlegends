import { act } from "@testing-library/react";
import { vi } from "vitest";

/** Drain any continuation scheduled by closing the ceremony before checking the day. */
export async function closeDrawAndFlush(close: () => void) {
	vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
	try {
		await act(async () => {
			close();
			await vi.runAllTimersAsync();
		});
	} finally {
		vi.useRealTimers();
	}
}
