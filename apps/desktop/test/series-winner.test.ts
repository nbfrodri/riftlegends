import { expect, test } from "vitest";
import { resultOf } from "../src/renderer/competition/series-result";

test("resultOf marks the winner won and the other team lost", () => {
	expect(resultOf("a", "a")).toBe("won");
	expect(resultOf("a", "b")).toBe("lost");
});

test("resultOf is undefined while the series has no winner", () => {
	expect(resultOf(null, "a")).toBeUndefined();
	expect(resultOf(undefined, "a")).toBeUndefined();
});

test("resultOf calls an empty slot lost once there is a winner", () => {
	expect(resultOf("a", null)).toBe("lost");
	expect(resultOf("a", undefined)).toBe("lost");
});
