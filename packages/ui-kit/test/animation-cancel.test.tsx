import { afterEach, expect, test } from "vitest";

// A cancelled Web Animation rejects its `finished` promise, which the spec
// marks as handled, so browsers report nothing. happy-dom left it unhandled:
// a Motion animation stopped while the test environment closed failed the run
// with "AbortError: The animation was canceled" (#1323).

const reasons: unknown[] = [];
const record = (reason: unknown) => reasons.push(reason);

afterEach(() => {
	process.off("unhandledRejection", record);
	reasons.length = 0;
});

test("cancelling a running animation leaves no unhandled rejection", async () => {
	process.on("unhandledRejection", record);
	const element = document.createElement("div");
	document.body.append(element);
	const animation = element.animate(
		[{ transform: "translateX(0)" }, { transform: "translateX(100%)" }],
		{ duration: 1000, iterations: Number.POSITIVE_INFINITY },
	);
	animation.cancel();
	// Node reports unhandled rejections once the current task's microtasks run.
	await new Promise((resolve) => setImmediate(resolve));
	expect(reasons).toEqual([]);
	await expect(animation.finished).rejects.toThrow("canceled");
});
