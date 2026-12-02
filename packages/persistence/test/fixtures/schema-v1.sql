-- A toy career as schema v1 wrote it (plan 13, #730). Frozen: it must open
-- with every later build, migrated to the build's schema. Two commands played.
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

INSERT INTO meta VALUES (1, 1, '0.1.0', 64769372, 22, '2026-01-03');
INSERT INTO content VALUES (1, '{"teams":[{"id":"t1","name":"Forge"}],"season":2026}');
INSERT INTO facts VALUES
	(0, 'toy.added', '{"n":1,"position":0,"total":1,"type":"toy.added"}'),
	(1, 'toy.dayEnded', '{"day":1,"position":1,"type":"toy.dayEnded"}'),
	(2, 'toy.added', '{"n":2,"position":2,"total":3,"type":"toy.added"}'),
	(3, 'toy.dayEnded', '{"day":2,"position":3,"type":"toy.dayEnded"}');
INSERT INTO state VALUES (1, 4, '{"total":3,"day":2}', 2,
	'{"kind":"toy.add","payload":{"n":2}}');
INSERT INTO series VALUES ('s1', '{"winner":"t1"}');
