import { expect, test } from "vitest";
import { compileUiKit, flat } from "./compile-css";

// Plan 32, A2: with "Reduce motion: Always", <html data-motion="reduce"> makes
// the motion-safe and motion-reduce variants act as if the system asked.
test("motion-reduce applies with the system setting and with the forced mark", async () => {
	const css = flat(await compileUiKit(["motion-reduce:transition-none"]));
	expect(css).toContain(
		"@media (prefers-reduced-motion: reduce) { .motion-reduce\\:transition-none { transition-property: none; } }",
	);
	expect(css).toContain(
		'.motion-reduce\\:transition-none:where([data-motion="reduce"], [data-motion="reduce"] *) { transition-property: none; }',
	);
});

test("motion-safe needs the system to allow motion and no forced mark", async () => {
	const css = flat(await compileUiKit(["motion-safe:transition"]));
	expect(css).toMatch(
		/@media \(prefers-reduced-motion: no-preference\) \{ \.motion-safe\\:transition:not\(:where\(\[data-motion="reduce"\], \[data-motion="reduce"\] \*\)\) \{ transition-property:/,
	);
	expect(css).not.toMatch(/\.motion-safe\\:transition \{/);
});
