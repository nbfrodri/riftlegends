import { act, renderHook } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { usePlayback } from "../src/renderer/match/playback";

test("#2239: a replay goes on paused at the second its clock kept, and plays from the start without one", () => {
	const clock: { current: number | undefined } = { current: undefined };
	const play = () =>
		renderHook(() => usePlayback(1800, "1", vi.fn(), clock)).result;
	const first = play();
	expect(first.current).toMatchObject({ second: 0, paused: false });
	act(() => first.current.skip());
	expect(play().current).toMatchObject({ second: 1800, paused: true });
	clock.current = undefined;
	expect(play().current).toMatchObject({ second: 0, paused: false });
});
