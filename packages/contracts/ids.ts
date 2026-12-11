import { z } from "zod";

// Plan 43 (#1291): one branded schema per kind of id, so one kind where
// another goes does not compile. Zod brands only what `parse` gives: the IPC
// and the disk still send plain strings. Same limits as the ids of the
// commands today.

const id = z.string().min(1).max(64);

export const teamId = id.brand<"TeamId">();
export const playerId = id.brand<"PlayerId">();
export const championId = id.brand<"ChampionId">();
export const competitionId = id.brand<"CompetitionId">();
export const stageId = id.brand<"StageId">();
export const seriesId = id.brand<"SeriesId">();

export type TeamId = z.output<typeof teamId>;
export type PlayerId = z.output<typeof playerId>;
export type ChampionId = z.output<typeof championId>;
export type CompetitionId = z.output<typeof competitionId>;
export type StageId = z.output<typeof stageId>;
export type SeriesId = z.output<typeof seriesId>;
