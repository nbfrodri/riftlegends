import {
	ROLES,
	type Role,
	STAFF_ROLES,
	type StaffRole,
} from "@rift-legends/contracts";
import { SegmentedControl } from "@rift-legends/ui-kit/components/segmented-control";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useCareerSession } from "./careers/career-session";
import { useActiveSeason } from "./competition/active-season";
import { CoreErrorMessage } from "./core";
import { useContentDatabase } from "./database/content-database";
import type { DatabasePlayer } from "./database/database-filters";
import { usePlayerCard } from "./database/player-card";
import { useStaffCard } from "./database/staff-dialog";
import { BrowseSessionProvider } from "./draft/session";
import { useNegotiations } from "./market/market-data";
import { MarketHeader } from "./market/market-header";
import { MovesView } from "./market/moves-view";
import { PlayersView } from "./market/players-view";
import { SearchesView } from "./market/searches/searches-view";
import { useSearchOrder } from "./market/searches/use-search-order";
import { StaffView } from "./market/staff-view";
import { type TalkCall, TalksView } from "./market/talks-view";

// The market (#385) lists the players of the content (#719). In a career it
// also has the header, the value and the contracts (plan 17, #1884), its staff
// (plan 29, #1943) and the views of the negotiations (#1887) and of the moves
// (#1888). Nothing is negotiated in them: a row opens the card.

type View = "players" | "staff" | "talks" | "searches" | "moves";

/** The views another screen can open it on. */
const OPENED = ["talks", "staff", "searches"] as const;

/**
 * What another screen opens it on: a view, the players of a position, the staff
 * for a post, a list or the order of a search for a position; without any, all
 * the players.
 */
interface MarketSearch {
	readonly view?: (typeof OPENED)[number] | undefined;
	readonly role?: Role | undefined;
	readonly post?: StaffRole | undefined;
	readonly list?: string | undefined;
}
export const parseMarketSearch = ({
	view,
	role,
	post,
	list,
}: Record<string, unknown>): MarketSearch => ({
	view: OPENED.find((one) => one === view),
	role: ROLES.find((one) => one === role),
	post: STAFF_ROLES.find((one) => one === post),
	list: typeof list === "string" ? list : undefined,
});

/** The `/mercado` screen: the career's session inside one, its own outside. */
export function MarketScreen({ view, role, post, list }: MarketSearch) {
	const career = useCareerSession();
	return (
		<BrowseSessionProvider>
			{career ? (
				<CareerMarket
					session={career.session}
					first={view}
					role={role}
					post={post}
					list={list}
				/>
			) : (
				<Market />
			)}
		</BrowseSessionProvider>
	);
}

const SCREEN =
	"flex h-full min-h-0 flex-col gap-[clamp(10px,1.4vh,18px)] px-[clamp(14px,1.35vw,28px)] py-[clamp(14px,2.1vh,24px)]";
const TITLE = "font-bold font-display uppercase leading-none tracking-heading";

/** Outside a career: only the players. */
function Market() {
	const { t } = useTranslation();
	const content = useContentDatabase();
	const { setOpen, card } = usePlayerCard(content);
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
	role,
	post,
	list,
}: {
	session: number;
	first?: View | undefined;
	role: Role | undefined;
	post: StaffRole | undefined;
	list: string | undefined;
}) {
	const { t } = useTranslation();
	const { mine, data: season } = useActiveSeason();
	const content = useContentDatabase();
	const { setOpen, card } = usePlayerCard(content);
	const { data, teams, players } = content;
	const { members, openStaff, staffCard } = useStaffCard(data);
	const [view, setView] = useState<View>(first);
	// Nobody pays for the staff's list until it is seen.
	const [staffSeen, setStaffSeen] = useState(view === "staff");
	const show = (next: View) => {
		setView(next);
		if (next === "staff") setStaffSeen(true);
	};
	const names = useMemo(
		() => new Map(teams.map(({ id, name }) => [id, name])),
		[teams],
	);
	const teamName = (id: string) => names.get(id) ?? id;
	const own = new Set(
		players.filter(({ team }) => team === mine).map(({ role }) => role),
	);
	const vacant = own.size ? ROLES.filter((role) => !own.has(role)) : [];
	const order = useSearchOrder({
		session,
		season,
		team: mine,
		content: data,
		players,
		members,
		vacant,
		// With a position but no list, it is there to order one.
		first: first === "searches" && !list ? role : undefined,
		onSent: () => show("searches"),
	});
	const openContract = (player: DatabasePlayer, trigger: HTMLElement) =>
		setOpen({ player, trigger, view: "contract" });
	const openTalk = ({ player: id, staff, ...call }: TalkCall) => {
		const player = players.find((one) => one.id === id);
		const member = members.find((one) => one.id === staff);
		if (player) setOpen({ player, view: "contract", ...call });
		if (member) openStaff(member, call.trigger, { view: "contract" });
	};
	return (
		<section className={SCREEN}>
			{/* As tall as the title: the views stick out into the gaps. */}
			<header className="flex h-[clamp(24px,2.1vw,40px)] shrink-0 items-center justify-between gap-4">
				<h1 className={cn(TITLE, "text-[clamp(24px,2.1vw,40px)]")}>
					{t("shell.nav.market")}
				</h1>
				<div className="flex items-center gap-3">
					{order.button}
					<ViewSwitch
						view={view}
						onChange={show}
						hasClub={mine !== undefined}
					/>
				</div>
			</header>
			<MarketHeader session={session} vacant={vacant} />
			{/* Kept in place, with its filters, sort, search and row (J3). */}
			<div hidden={view !== "players"} className="flex min-h-0 flex-1">
				<PlayersView
					content={content}
					role={view === "searches" ? undefined : role}
					onOpen={setOpen}
				/>
			</div>
			{data?.staff && staffSeen && (
				<div hidden={view !== "staff"} className="flex min-h-0 flex-1">
					<StaffView
						staff={data.staff}
						members={members}
						teams={teams}
						mine={mine}
						post={post}
						onOpen={openStaff}
					/>
				</div>
			)}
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
			{season && view === "searches" && mine !== undefined && (
				<SearchesView
					season={season}
					team={mine}
					players={players}
					members={members}
					first={list}
					blocked={order.blocked}
					onOrder={order.open}
					onContract={openContract}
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
			{order.dialog}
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
				{ value: "staff", label: t("market.view.staff") },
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
				...(hasClub
					? [
							{
								value: "searches" as const,
								label: t("market.view.searches"),
							},
						]
					: []),
				{ value: "moves", label: t("market.view.moves") },
			]}
		/>
	);
}
