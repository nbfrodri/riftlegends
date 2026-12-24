import type { QueryKind, QueryViews } from "@rift-legends/contracts";
import type { careersCore } from "./careers-core";

type Apis = ReturnType<ReturnType<typeof careersCore>["apis"]>;
type Changes = {
	[K in QueryKind]?: (view: QueryViews[K]) => QueryViews[K];
};

/** The core answers some queries with a change of what it would say. */
export function withViews(apis: Pick<Apis, "core">, changes: Changes) {
	const query = apis.core.query.getMockImplementation();
	if (!query) throw new Error("no query");
	apis.core.query.mockImplementation(async (request) => {
		const result = (await query(request)) as { ok: boolean; view?: unknown };
		const change = changes[request.kind as QueryKind] as
			| ((view: unknown) => unknown)
			| undefined;
		return (
			change && result.ok ? { ...result, view: change(result.view) } : result
		) as never;
	});
}
