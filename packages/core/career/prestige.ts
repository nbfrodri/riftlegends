export const climb = (
	clubs: readonly { team: string; fans: number; seed: number }[],
): string[] => clubs.map(({ team }) => team);
