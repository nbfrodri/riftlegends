import { SegmentedControl } from "@rift-legends/ui-kit/components/segmented-control";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useCareerSession } from "./careers/career-session";
import { useActiveSeason } from "./competition/active-season";
import { CoreErrorMessage } from "./core";
import { useContentDatabase } from "./database/content-database";
import type { DatabasePlayer } from "./database/database-filters";
import { type OpenPlayer, PlayerDialog } from "./database/player-dialog";
import { useStaffCard } from "./database/staff-dialog";
import { useStatsSource } from "./database/stats-queries";
import { BrowseSessionProvider } from "./draft/session";
import { useNegotiations } from "./market/market-data";
import { MarketHeader } from "./market/market-header";
import { MovesView } from "./market/moves-view";
import { PlayersView } from "./market/players-view";
import { type TalkCall, TalksView } from "./market/talks-view";

// The market (#385) lists the players of the content (#719). In a career it
// also has the header, the value and the contracts (plan 17, #1884), and the
// views of the negotiations (#1887) and of the moves (#1888). Nothing is
// negotiated in them: a row opens the card.

type View = "players" | "talks" | "moves";

/** The view another screen opens it on; without one, the players. */
interface MarketSearch {
	readonly view?: "talks" | undefined;
}
export const parseMarketSearch = ({
	view,
}: Record<string, unknown>): MarketSearch => ({
	view: view === "talks" ? view : undefined,
});

/** The `/mercado` screen: the career's session inside one, its own outside. */
export function MarketScreen({ view }: MarketSearch) {
	const career = useCareerSession();
	return (
		<BrowseSessionProvider>
			{career ? (
				<CareerMarket session={career.session} first={view} />
			) : (
				<Market />
			)}
		</BrowseSessionProvider>
	);
}

const SCREEN =
	"flex h-full min-h-0 flex-col gap-[clamp(10px,1.4vh,18px)] px-[clamp(14px,1.35vw,28px)] py-[clamp(14px,2.1vh,24px)]";
const TITLE = "font-bold font-display uppercase leading-none tracking-heading";

/** The players and their card, which every view opens. */
function useMarket() {
	const content = useContentDatabase();
	const [open, setOpen] = useState<OpenPlayer | null>(null);
	const stats = useStatsSource();
	return {
		content,
		setOpen,
		card: open && (
			<PlayerDialog
				key={open.player.id}
				open={open}
				players={content.players}
				averages={content.data?.averages ?? []}
				championNames={content.championNames}
				stats={stats}
				onClose={() => setOpen(null)}
			/>
		),
	};
}

/** Outside a career: only the players. */
function Market() {
	const { t } = useTranslation();
	const { content, setOpen, card } = useMarket();
	return (
		<section className={SCREEN}>
			<h1 className={cn(TITLE, "text-[clamp(29px,2.5vw,48px)]")}>
				{t("shell.nav.market")}
			</h1>
			<PlayersView content={content} onOpen={setOpen} />
			{content.error && <CoreErrorMessage error={content.error} />}
			{card}
		</section>
	);
}

function CareerMarket({
	session,
	first = "players",
}: {
	session: number;
	first?: View | undefined;
}) {
	const { t } = useTranslation();
	const { mine } = useActiveSeason();
	const { content, setOpen, card } = useMarket();
	const { data, teams, players } = content;
	const { members, openStaff, staffCard } = useStaffCard(data);
	const [view, setView] = useState<View>(first);
	const names = useMemo(
		() => new Map(teams.map(({ id, name }) => [id, name])),
		[teams],
	);
	const teamName = (id: string) => names.get(id) ?? id;
	const openContract = (player: DatabasePlayer, trigger: HTMLElement) =>
		setOpen({ player, trigger, view: "contract" });
	const openTalk = ({ player: id, staff, ...call }: TalkCall) => {
		const player = players.find((one) => one.id === id);
		const member = members.find((one) => one.id === staff);
		if (player) setOpen({ player, view: "contract", ...call });
		if (member) openStaff(member, call.trigger);
	};
	return (
		<section className={SCREEN}>
			{/* As tall as the title: the views stick out into the gaps. */}
			<header className="flex h-[clamp(24px,2.1vw,40px)] shrink-0 items-center justify-between gap-4">
				<h1 className={cn(TITLE, "text-[clamp(24px,2.1vw,40px)]")}>
					{t("shell.nav.market")}
				</h1>
				<ViewSwitch
					view={view}
					onChange={setView}
					hasClub={mine !== undefined}
				/>
			</header>
			<MarketHeader session={session} />
			{/* Kept in place, with its filters, sort, search and row (J3). */}
			<div hidden={view !== "players"} className="flex min-h-0 flex-1">
				<PlayersView content={content} onOpen={setOpen} />
			</div>
			{data && view === "talks" && mine !== undefined && (
				<TalksView
					team={mine}
					teamName={teamName}
					players={players}
					members={members}
					onOpen={openTalk}
					onSearch={() => setView("players")}
				/>
			)}
			{data && view === "moves" && (
				<MovesView
					mine={mine}
					teams={teams}
					teamName={teamName}
					players={players}
					onOpen={openContract}
				/>
			)}
			{content.error && <CoreErrorMessage error={content.error} />}
			{card}
			{staffCard}
		</section>
	);
}

/** A user without a club has nothing to negotiate. */
function ViewSwitch({
	view,
	onChange,
	hasClub,
}: {
	view: View;
	onChange: (view: View) => void;
	hasClub: boolean;
}) {
	const { t } = useTranslation();
	const negotiations = useNegotiations().data ?? [];
	const pending = negotiations.filter(
		({ status }) => status === "your-turn",
	).length;
	const badge = pending > 0 && (
		<span
			aria-hidden="true"
			className={cn(
				"ml-2 inline-grid h-5 min-w-5 place-items-center px-1 font-bold text-[13px] leading-none",
				view === "talks"
					? "bg-on-action text-action"
					: "bg-action text-on-action",
			)}
		>
			{pending}
		</span>
	);
	return (
		<SegmentedControl
			label={t("market.view.label")}
			value={view}
			onChange={onChange}
			className="text-[14px]"
			options={[
				{ value: "players", label: t("market.view.players") },
				...(hasClub
					? [
							{
								value: "talks" as const,
								label: (
									<>
										{t("market.view.talks")}
										{badge}
									</>
								),
								...(pending > 0 && {
									description: t("market.view.pending", { count: pending }),
								}),
							},
						]
					: []),
				{ value: "moves", label: t("market.view.moves") },
			]}
		/>
	);
}
