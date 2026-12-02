/** Version of the tables below; a migration raises it (plan 13, #730). */
export const SCHEMA_VERSION = 1;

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
