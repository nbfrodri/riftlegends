import { describe, expectTypeOf, it } from "vitest";
import type {
	careerSessionQueries,
	competitionQueries,
	DraftView,
	debugQueries,
	draftQueries,
	oddsQueries,
	QueryViews,
	SeriesSummary,
} from "../index";

type Kinds<Q extends { kinds: object }> = keyof Q["kinds"];

describe("QueryViews", () => {
	it("has a view for each query of the catalogs, and no other", () => {
		expectTypeOf<keyof QueryViews>().toEqualTypeOf<
			| Kinds<typeof draftQueries>
			| Kinds<typeof oddsQueries>
			| Kinds<typeof competitionQueries>
			| Kinds<typeof debugQueries>
			| Kinds<typeof careerSessionQueries>
		>();
	});

	it("gives a kind that two catalogs share one view", () => {
		expectTypeOf<QueryViews["draft.view"]>().toEqualTypeOf<DraftView | null>();
		expectTypeOf<QueryViews["series.summary"]>().toEqualTypeOf<SeriesSummary>();
	});
});
