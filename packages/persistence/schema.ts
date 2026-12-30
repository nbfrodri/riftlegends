import { withTwentyFiveAttributes } from "./attributes";
import { withMeleeChampions } from "./melee";
import { withEmptyPeople } from "./people";
import {
	withBaronAfterPick,
	withDrakeEffects,
	withEarlyFade,
	withElderAfterSoul,
	withGoldWeights,
	withInhibitorGold,
	withLaneKills,
	withLevelsAndItems,
	withObjectiveRules,
	withPatchGold,
	withPlayChances,
	withRebuildingNexusTowers,
	withSideAndNoBaronPlays,
	withStructurePace,
} from "./rules";
import { withBoardHistory, withOffers, withSackingOption } from "./sacking";
import { withStaff, withStaffPositions } from "./staff";

/**
 * Schema v1 (plan 13). One file per career: its versions, its own copy of the
 * content, the append-only facts and the current state, whose series records
 * are rows of their own (#727). Each table with one row checks `id = 1`.
 * Projections come with #731.
 */
export const SCHEMA_V1 = `
CREATE TABLE meta (
	id INTEGER PRIMARY KEY CHECK (id = 1),
	schema_version INTEGER NOT NULL,
	game_version TEXT NOT NULL,
	content_version INTEGER NOT NULL,
	sim_version INTEGER NOT NULL,
	game_date TEXT NOT NULL
) STRICT;

CREATE TABLE content (
	id INTEGER PRIMARY KEY CHECK (id = 1),
	json TEXT NOT NULL
) STRICT;

CREATE TABLE facts (
	position INTEGER PRIMARY KEY CHECK (position >= 0),
	type TEXT NOT NULL,
	fact TEXT NOT NULL
) STRICT;

CREATE TABLE state (
	id INTEGER PRIMARY KEY CHECK (id = 1),
	position INTEGER NOT NULL,
	state TEXT NOT NULL,
	last_expected INTEGER NOT NULL,
	last_key TEXT NOT NULL
) STRICT;

CREATE TABLE series (
	id TEXT PRIMARY KEY,
	record TEXT NOT NULL
) STRICT;
`;

/**
 * One step of the schema (plan 13, #730): `MIGRATIONS[0]` takes a career from
 * v1 to v2, and so on. Its SQL changes the tables; its pure `state` and
 * `content` functions, when the core's state or content changes shape,
 * rewrite the saved state or the content copy (their JSON). A migration is
 * never edited once released: a fix is a new migration.
 */
export interface Migration {
	readonly sql?: string;
	readonly state?: (state: string) => string;
	readonly content?: (content: string) => string;
}

/**
 * The migrations of this build, in order. When adding one, freeze a career of
 * the version it leaves in `test/fixtures/schema-v<N>.sql`.
 */
export const MIGRATIONS: readonly Migration[] = [
	// v2 (plan 28, #804): what the career manager lists, which the core never
	// reads. A v1 career takes its team and content from `career.created`.
	{
		sql: `
ALTER TABLE meta ADD COLUMN name TEXT NOT NULL DEFAULT '';
ALTER TABLE meta ADD COLUMN ironman INTEGER NOT NULL DEFAULT 0 CHECK (ironman IN (0, 1));
ALTER TABLE meta ADD COLUMN team TEXT NOT NULL DEFAULT '';
ALTER TABLE meta ADD COLUMN content_label TEXT NOT NULL DEFAULT '';
ALTER TABLE meta ADD COLUMN last_opened TEXT NOT NULL DEFAULT '';
UPDATE meta SET
	team = coalesce((SELECT json_extract(fact, '$.team') FROM facts
		WHERE type = 'career.created'), ''),
	content_label = coalesce((SELECT json_extract(fact, '$.content') FROM facts
		WHERE type = 'career.created'), '');
`,
	},
	// v3 (plan 34, #901): the five attributes of plan 34 for each player of the
	// content copy, from the player's own attributes and marked as estimated.
	{ content: withTwentyFiveAttributes },
	// v4 (#904, #883): the rules of the content copy, with the herald's despawn,
	// the nexus towers' respawn and the rebuilt nexus tower's bounty.
	{ content: withRebuildingNexusTowers },
	// v5 (plan 38, #1115): the gold, the weight of the gold lead and the
	// commit of a win by one player of this build in the rules of the content
	// copy, always.
	{ content: withStructurePace },
	// v6 (plan 14 §6, #1097): the sacking option in the career's state. A
	// career saved before it has it off and not chosen, so it can turn it on
	// once. Frozen: it does not read the core's state type.
	{ state: withSackingOption },
	// v7 (plan 14 §6, #1098): the board's history and the sacking in the
	// state. A career saved before has no history and nobody sacked. Frozen.
	{ state: withBoardHistory },
	// v8 (plan 38, #1133): the gold of an inhibitor in the rules of the content
	// copy, always.
	{ content: withInhibitorGold },
	// v9 (plan 35, #905): the elder of the rules of the content copy without a
	// time of its own: it comes after the soul.
	{ content: withElderAfterSoul },
	// v10 (plan 08, #338): the experience, items and power spikes of each player
	// in the rules of the content copy, without the level and haste curves.
	{ content: withLevelsAndItems },
	// v11 (#1548): whether each champion of the content copy is melee, which
	// the fights read.
	{ content: withMeleeChampions },
	// v12 (#1331): older readers reject previousSeason. Advance the schema
	// without backfilling stats that were never part of the frozen copy.
	{},
	// v13 (#1429): the series rows of a closed season stay under its year,
	// `<year>:<id>`, and the host checks them. Older builds would read them as
	// series of the season in play: they refuse the career as too new.
	{},
	// v14 (plan 14 §6, #1101): the open offers and the closed seasons the
	// reputation reads in the career's state. A career saved before has none.
	// Frozen: it does not read the core's state type.
	{ state: withOffers },
	// v15 (plan 29, #1438): the staff of the teams in the content copy, frozen
	// as this build's real content has it, and the staff positions the manager
	// set in the state, none yet. Frozen: neither reads the core.
	{ content: withStaff, state: withStaffPositions },
	// v16 (plan 52, #1758): the AI managers in the career's state. A career
	// saved before has none: the core generates them from its season's seed
	// when it reads it, so the file does not change. Older builds would refuse
	// the field as damage: they refuse the career as too new.
	{},
	// v17 (plan 17, #1614): each player's personality in the content copy of
	// a new career. A copy saved before has none: the core reads its players
	// as balanced, so the file does not change. Older builds would refuse the
	// field as damage: they refuse the career as too new.
	{},
	// v18 (plan 08, #354): the early fade in the rules of the content copy,
	// always.
	{ content: withEarlyFade },
	// v19 (plan 35, #1347): how often the plays of a map happen in the rules of
	// the content copy, always.
	{ content: withPlayChances },
	// v20 (plan 35, #911 and #912): what each drake type and soul weigh, hextech's
	// haste and the vengeance in the rules of the content copy, always.
	{ content: withDrakeEffects },
	// v21 (plan 35, #893 and #1254): the objective gold of patch 26.1 and how
	// often the baron is taken in the rules of the content copy, always.
	{ content: withObjectiveRules },
	// v22 (plan 08, #540): how often a won lane kills in the rules of the content
	// copy, always.
	{ content: withLaneKills },
	// v23 (plan 30, #1613): the contracts of players and staff in the career's
	// state. A career saved before has none: the core signs the ones a new
	// career would have when it reads it, so the file does not change. Older
	// builds would refuse the field as damage: they refuse the career as too new.
	{},
	// v24 (plan 17, #1617): the offers of the market and what it keeps of the
	// players in the career's state. A career saved before has none, so the file
	// does not change. Older builds would refuse the field as damage: they
	// refuse the career as too new.
	{},
	// v25 (plan 08, #1926): what the gold lead weighs in each kind of contest and
	// what the blue side brings in the rules of the content copy, always.
	{ content: withGoldWeights },
	// v26 (plan 35, #1982 and #1951): how often the baron is taken after picking
	// off a rival in the rules of the content copy, and without its share with
	// the rival's base open, always.
	{ content: withBaronAfterPick },
	// v27 (plan 35, #2005): the rules of the content copy no longer say how often
	// the baron is taken, which the simulation reads from the pros' counts, and
	// have the blue side refitted with the power phases, always.
	{ content: withSideAndNoBaronPlays },
	// v28 (plan 17, #1741): the last day without series the career rested on in
	// its state. A career saved before has none, so the file does not change.
	// Older builds would ignore it and play again from the last series: they
	// refuse the career as too new.
	{},
	// v29 (plan 16, #1433): the career's seed, which `career.created` has, and
	// what the years made of its players in its state. In a career saved before
	// nobody has any hundredth kept: they are a year older from its next
	// preseason, and its attributes, levels and facts stay as they were.
	{
		sql: `
UPDATE state SET state = json_insert(state,
	'$.seed', coalesce((SELECT json_extract(fact, '$.seed') FROM facts
		WHERE type = 'career.created'), 0),
	'$.development', json('[]'))
WHERE json_valid(state);
`,
	},
	// v30 (plan 38, #1301): the gold of patch 26.01 for the kills, the assists,
	// the towers by level and the inhibitors in the rules of the content copy,
	// always.
	{ content: withPatchGold },
	// v31 (plan 53, #1800): the second divisions, the legends and the real free
	// agents in the content copy of a new career, and their lists empty in one
	// saved before. Older builds would refuse them as damage: they refuse the
	// career as too new.
	{ content: withEmptyPeople },
];

/** The schema a list of migrations leads to: v1 plus one per migration. */
export const schemaVersionOf = (migrations: readonly Migration[]) =>
	1 + migrations.length;

/** Version of the tables of this build. */
export const SCHEMA_VERSION = schemaVersionOf(MIGRATIONS);
