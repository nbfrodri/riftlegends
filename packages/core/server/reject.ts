import type { CoreError } from "@rift-legends/contracts";

/** Builds a rejected command outcome. */
export const reject = (
	code: CoreError["code"],
	params: CoreError["params"] = {},
) => ({
	ok: false as const,
	error: { code, params },
});
