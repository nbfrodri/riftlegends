import type { QueryKind, QueryViews } from "@rift-legends/contracts";
import type { careersCore } from "./careers-core";

type Apis = ReturnType<ReturnType<typeof careersCore>["apis"]>;

/** The query `kind` answers `change` of what the core says. */
export function withView<K extends QueryKind>(
	apis: Pick<Apis, "core">,
	kind: K,
	change: (view: QueryViews[K], params: object) => QueryViews[K],
) {
	const query = apis.core.query.getMockImplementation();
	if (!query) throw new Error("no query");
	apis.core.query.mockImplementation(async (request) => {
		const result = (await query(request)) as { ok: boolean; view?: unknown };
		return request.kind === kind && result.ok
			? ({
					...result,
					view: change(result.view as QueryViews[K], request.params),
				} as never)
			: (result as never);
	});
}

/** Keeps the core's answers to `kind` waiting until the returned call. */
export function hold(core: Apis["core"], kind: QueryKind) {
	const query = core.query.getMockImplementation();
	if (!query) throw new Error("no query");
	let release = () => {};
	const gate = new Promise<void>((resolve) => {
		release = resolve;
	});
	core.query.mockImplementation(async (request) => {
		if (request.kind === kind) await gate;
		return query(request);
	});
	return release;
}
