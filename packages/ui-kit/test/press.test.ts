import { expect, test } from "vitest";
import { compileUiKit, flat } from "./compile-css";

const ENABLED =
	'.press:active:not(:disabled, [data-disabled], [aria-disabled="true"])';

// #376: one press state for every control. It darkens and sinks 1 px, never on
// a disabled control, and with reduced motion it only darkens. Plan 32, A2:
// reduced motion forced from Settings (data-motion="reduce") does the same.
test("the press utility darkens and sinks enabled controls, without motion when reduced", async () => {
	const css = flat(await compileUiKit(["press"]));
	expect(css).toContain(
		`${ENABLED} { filter: brightness(0.88); translate: 0 1px; }`,
	);
	// Same selector as the sink, so it wins by coming later.
	expect(css).toContain(
		`@media (prefers-reduced-motion: reduce) { ${ENABLED} { translate: none; } }`,
	);
	expect(css).toContain(
		`:where([data-motion="reduce"]) ${ENABLED} { translate: none; }`,
	);
});
