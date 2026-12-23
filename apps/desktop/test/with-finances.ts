import type { CareerFinances } from "@rift-legends/contracts";
import type { careersCore } from "./careers-core";

type Apis = ReturnType<ReturnType<typeof careersCore>["apis"]>;

/** `career.finances` answers `change` of what the core says. */
export function withFinances(
	apis: Pick<Apis, "core">,
	change: (view: CareerFinances) => CareerFinances,
) {
	const query = apis.core.query.getMockImplementation();
	if (!query) throw new Error("no query");
	apis.core.query.mockImplementation(async (request) => {
		const result = (await query(request)) as { ok: boolean; view?: unknown };
		return request.kind === "career.finances" && result.ok
			? ({
					...result,
					view: change(result.view as CareerFinances),
				} as never)
			: (result as never);
	});
}
