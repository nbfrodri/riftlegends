import type { StaffRole } from "@rift-legends/contracts";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useGameDate, useSeasonYear } from "../careers/career-session";
import { usePostHelp } from "../database/card/posts";
import { PersonTable } from "../database/database-tables";
import { type Member, type Staff, staffSlots } from "../database/staff-table";
import { ActiveFilterChips, MarketFilterPanel } from "../market-filter-panel";
import {
	EMPTY_FILTERS,
	filterStaff,
	type MarketFilters,
} from "../market-filters";
import { playerAge } from "../player-age";
import { useMarketOverview, useStaffTerms } from "./market-data";
import { bounds, clubOptions, Pending, termBounds } from "./players-view";
import { PostChoice } from "./post-choice";
import { useStaffColumns } from "./staff-columns";
import { candidates, wouldLeave } from "./staff-rows";

// The staff of a career's Market (plan 29, hiring, U1; #1943): everybody by how
// good they would be in a post, the user's own people included. A row opens
// their card.

/** What the user's club can pay for a clause. */
function usePurse() {
	const { data } = useMarketOverview();
	return useMemo(
		() =>
			data
				? {
						open: data.window.status === "open" && data.lockedBy === null,
						left: data.limits.transfers,
					}
				: null,
		[data],
	);
}

/** Every post of the user's club with who has it; none without a club. */
function useHolders(
	mine: string | undefined,
	positions: Staff["positions"],
	members: readonly Member[],
) {
	const { t } = useTranslation();
	return useMemo(
		() =>
			mine === undefined
				? []
				: staffSlots(positions[mine], t).map((slot) => ({
						slot,
						person: members.find(({ id }) => id === slot.id),
					})),
		[mine, positions, members, t],
	);
}

export function StaffView({
	staff,
	members,
	teams,
	mine,
	post: first = "headCoach",
	onOpen,
}: {
	staff: Staff;
	members: readonly Member[];
	teams: Parameters<typeof clubOptions>[0];
	/** The user's club, if any. */
	mine: string | undefined;
	/** The one to start on. */
	post?: StaffRole | undefined;
	onOpen: (
		person: Member,
		trigger: HTMLElement | null,
		/** What they are looked at for. */
		opening: { readonly post: StaffRole },
	) => void;
}) {
	const { t } = useTranslation();
	const [post, setPost] = useState<StaffRole>(first);
	const [filters, setFilters] = useState<MarketFilters>(EMPTY_FILTERS);
	const date = useGameDate();
	const season = useSeasonYear() ?? 0;
	const { terms, ready, error } = useStaffTerms();
	const help = usePostHelp(staff.weights);
	const holders = useHolders(mine, staff.positions, members);
	const rows = useMemo(
		() => candidates(members, terms, post),
		[members, terms, post],
	);
	const shown = useMemo(
		() => filterStaff(rows, filters, date),
		[rows, filters, date],
	);
	const columns = useStaffColumns({
		post,
		postHelp: help(post),
		rival: useMemo(() => wouldLeave(holders, post), [holders, post]),
		purse: usePurse(),
		mine,
		season,
		onTeam: useCallback((team) => setFilters((f) => ({ ...f, team })), []),
	});
	const options = useMemo(
		() => ({
			...clubOptions(teams, filters.league),
			...termBounds(rows),
			age: bounds(rows.flatMap((p) => playerAge(p.birthDate, date) ?? [])),
			rating: bounds(rows.map(({ level }) => level)) ?? ([0, 100] as const),
		}),
		[teams, filters.league, rows, date],
	);
	const choosePost = (next: StaffRole) => {
		setPost(next);
		// The levels are others: a range of them would not mean the same.
		setFilters((f) => ({ ...f, rating: {} }));
	};
	// The card tells the level in the role they are known for, not in the post.
	const openCard = ({ id }: Member, trigger: HTMLElement | null) => {
		const member = members.find((one) => one.id === id);
		if (member) onOpen(member, trigger, { post });
	};
	if (!ready) return <Pending error={error} />;
	return (
		<div className="flex min-h-0 flex-1 gap-[clamp(10px,1vw,16px)]">
			<MarketFilterPanel
				staff
				filters={filters}
				onChange={setFilters}
				season={season}
				{...options}
			/>
			<section
				aria-label={t("database.tab.staff")}
				className="flex min-w-0 flex-1 flex-col gap-2"
			>
				<PostChoice value={post} holders={holders} onChange={choosePost} />
				<ActiveFilterChips
					filters={filters}
					onChange={setFilters}
					teamName={(id) => teams.find((team) => team.id === id)?.name ?? id}
				/>
				<PersonTable
					rows={shown}
					columns={columns}
					total={members.length}
					onOpen={openCard}
					staff
				/>
			</section>
		</div>
	);
}
