import type { Scored } from "./choose";
import type { AiContext } from "./context";

export const withCrossings = (
	_ctx: AiContext,
	candidates: readonly Scored[],
): readonly Scored[] => candidates;
