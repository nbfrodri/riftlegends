import { z } from "zod";
import {
	seriesId as seriesText,
	stageId as stageText,
} from "./competition/format.ts";

// Plan 43 (#1291): one branded schema per kind of id, so one kind where
// another goes does not compile. Zod brands only what `parse` gives: the IPC
// and the disk still send plain strings. Same limits as the ids of the
// commands: 64, and 256 for a series, which names its competition, stage and
// fixture (#1359). Stage and series take theirs from the competition schemas.

const id = z.string().min(1).max(64);

export const teamId = id.brand<"TeamId">();
export const playerId = id.brand<"PlayerId">();
export const championId = id.brand<"ChampionId">();
export const competitionId = id.brand<"CompetitionId">();
export const stageId = stageText.brand<"StageId">();
export const seriesId = seriesText.brand<"SeriesId">();
export const staffId = id.brand<"StaffId">();

export type TeamId = z.output<typeof teamId>;
export type PlayerId = z.output<typeof playerId>;
export type ChampionId = z.output<typeof championId>;
export type CompetitionId = z.output<typeof competitionId>;
export type StageId = z.output<typeof stageId>;
export type SeriesId = z.output<typeof seriesId>;
export type StaffId = z.output<typeof staffId>;
