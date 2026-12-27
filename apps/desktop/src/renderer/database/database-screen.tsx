import { SegmentedControl } from "@rift-legends/ui-kit/components/segmented-control";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { CoreErrorMessage } from "../core";
import { BrowseSessionProvider } from "../draft/session";
import type { StatChoice } from "./card/use-card-stats";
import { useContentDatabase } from "./content-database";
import { DatabaseCompare } from "./database-compare";
import type { DatabasePlayer } from "./database-filters";
import { PlayerTable } from "./database-tables";
import { type OpenPlayer, PlayerDialog } from "./player-dialog";
import { useStaffCard } from "./staff-dialog";
import { StaffTable } from "./staff-table";
import { StatLeaders } from "./stat-leaders";
import { useStatsSource } from "./stats-queries";
import { TeamList } from "./team-list";

// The database section (#443): every player, team and staff member of the content,
// and the stat leaders of each league and season (plan 42, E9).

type Tab = "players" | "teams" | "staff" | "leaders" | "compare";

/** The `/base-de-datos` screen: the career's session inside one, its own outside. */
export function DatabaseScreen() {
	return (
		<BrowseSessionProvider>
			<Database />
		</BrowseSessionProvider>
	);
}

function Database() {
	const { t } = useTranslation();
	const stats = useStatsSource();
	const { block, blocked, data, error, teams, players, championNames } =
		useContentDatabase(stats.career);
	const [tab, setTab] = useState<Tab>("players");
	const [start, setStart] = useState<{ id: string; choice: StatChoice }>();
	const [open, setOpen] = useState<OpenPlayer | null>(null);
	const { members, openStaff, staffCard } = useStaffCard(data);
	const openPlayer = (player: DatabasePlayer, trigger: HTMLElement | null) =>
		setOpen({ player, trigger });

	return (
		<section className="flex h-full min-h-0 flex-col gap-[clamp(10px,1.4vh,18px)] px-[clamp(14px,1.35vw,28px)] py-[clamp(14px,2.1vh,24px)]">
			<header className="flex flex-wrap items-center justify-between gap-3">
				<h1 className="font-bold font-display text-[clamp(29px,2.5vw,48px)] uppercase leading-none tracking-heading">
					{t("shell.nav.database")}
				</h1>
				<SegmentedControl
					label={t("database.section")}
					value={tab}
					onChange={(next: Tab) => {
						setStart(undefined);
						setTab(next);
					}}
					options={[
						{ value: "players", label: t("database.tab.players") },
						{ value: "teams", label: t("database.tab.teams") },
						{ value: "staff", label: t("database.tab.staff") },
						{ value: "compare", label: t("database.tab.compare") },
						{ value: "leaders", label: t("database.tab.leaders") },
					]}
					className="text-[13px]"
				/>
			</header>
			{blocked
				? block !== "checking" && (
						<p className="text-muted">{t("database.missing")}</p>
					)
				: data && (
						<>
							{staffCard}
							{tab === "players" && (
								<PlayerTable
									players={players}
									teams={teams}
									onOpen={openPlayer}
								/>
							)}
							{tab === "teams" && (
								<TeamList
									members={members}
									positions={data.staff?.positions}
									onStaff={openStaff}
									teams={teams}
									players={players}
									onOpen={openPlayer}
								/>
							)}
							{tab === "staff" && (
								<StaffTable members={members} onOpen={openStaff} />
							)}
							{tab === "compare" && (
								<DatabaseCompare
									players={players}
									source={stats}
									start={start}
								/>
							)}
							{tab === "leaders" && (
								<StatLeaders
									players={players}
									teams={teams}
									onOpen={(player, trigger, season, line) =>
										setOpen({ player, trigger, view: "stats", season, line })
									}
								/>
							)}
						</>
					)}
			{error && <CoreErrorMessage error={error} />}
			{open && (
				<PlayerDialog
					key={open.player.id}
					open={open}
					players={players}
					averages={data?.averages ?? []}
					championNames={championNames}
					stats={stats}
					onCompare={(id, choice) => {
						setStart({ id, choice });
						setOpen(null);
						setTab("compare");
					}}
					onClose={() => setOpen(null)}
				/>
			)}
		</section>
	);
}
