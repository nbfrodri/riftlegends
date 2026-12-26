import {
	CONTRACT_VERSION,
	type CommandOf,
	type careerCommands,
} from "@rift-legends/contracts";
import { useCallback, useState } from "react";
import type { CoreFact } from "../../shared/bridge";
import type { SeasonHandle } from "../competition/season";
import { CoreRequestError, useCore } from "../core";

type Body<C> = C extends { kind: unknown; payload: unknown }
	? Pick<C, "kind" | "payload">
	: never;
/** Without what `useSeasonCommand` fills in. */
export type SeasonCommand = Body<CommandOf<typeof careerCommands.kinds>>;

/**
 * Sends one command at a time to the career of `season` and keeps the
 * position its next one needs. `send` gives the facts, or `null` when the core
 * refuses: the refusal stays in `error` until the next command or `clear`.
 */
export function useSeasonCommand(season: SeasonHandle) {
	const core = useCore();
	const [sending, setSending] = useState(false);
	const [error, setError] = useState<CoreRequestError | null>(null);
	const send = useCallback(
		async (command: SeasonCommand): Promise<readonly CoreFact[] | null> => {
			setSending(true);
			setError(null);
			try {
				const result = await core.send({
					v: CONTRACT_VERSION,
					sessionId: season.sessionId,
					expectedPosition: season.position.current,
					...command,
				});
				if (!result.ok) {
					setError(new CoreRequestError(result.error));
					return null;
				}
				season.position.current = result.position;
				return result.facts;
			} finally {
				setSending(false);
			}
		},
		[core, season],
	);
	const clear = useCallback(() => setError(null), []);
	return { send, sending, error, clear };
}
