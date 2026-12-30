import {
	type ContentDatabase,
	STAFF_ROLES,
	type StaffAttribute,
	type StaffRole,
} from "@rift-legends/contracts";
import type { Translate } from "@rift-legends/i18n";
import type {
	SearchSelectGroup,
	SearchSelectItem,
} from "@rift-legends/ui-kit/components/search-select";
import { useNavigate } from "@tanstack/react-router";
import {
	type ComponentProps,
	type ReactNode,
	type RefObject,
	useMemo,
	useState,
} from "react";
import { useTranslation } from "react-i18next";
import { useCareerSession } from "../careers/career-session";
import { useFinances } from "../careers/finances";
import { useCareerClub } from "../competition/active-season";
import { useContentDatabase } from "../competition/season";
import { EstimatedText } from "../estimated-mark";
import { StaffValue } from "../market/value-in-card";
import { type Cohort, staffGroups } from "./card/card-groups";
import { ATTRIBUTE_FLOOR, type Chart } from "./card/chart";
import { StaffContract } from "./card/contract/contract-view";
import {
	compareItem,
	ownItem,
	PersonCard,
	type PersonView,
} from "./card/person-card";
import { LevelFigure } from "./card/portrait";
import { Posts } from "./card/posts";
import { VersusRow } from "./card/versus";
import { type OwnMember, ownStaff } from "./own-club";
import { type Member, type Staff, staffRows, staffSlots } from "./staff-table";

/** What a card opens on: another view than the profile, or the post they are looked at for. */
interface Opening {
	readonly view?: PersonView;
	readonly post?: StaffRole;
}

export function useStaffCard(data?: ContentDatabase) {
	const members = useMemo(() => staffRows(data), [data]);
	const [open, setOpen] = useState<
		| (Opening & {
				member: Member;
				trigger: HTMLElement | null;
		  })
		| null
	>(null);
	return {
		members,
		openStaff: (
			member: Member,
			trigger: HTMLElement | null,
			opening: Opening = {},
		) => setOpen({ member, trigger, ...opening }),
		staffCard: open && data?.staff && (
			<StaffDialog
				{...open}
				// What is done in the card can take them to another club.
				member={members.find(({ id }) => id === open.member.id) ?? open.member}
				members={members}
				staff={data.staff}
				onClose={() => setOpen(null)}
			/>
		),
	};
}

/** The comparison value of the average of the post. */
const AVERAGE = "average:role";

/** Those of the same known post, and their average. */
const cohortOf = (
	{ knownRole: { role } }: Member,
	members: readonly Member[],
	staff: Staff,
	t: Translate,
): Cohort<StaffAttribute> => ({
	who: t(`staff.role.${role}`),
	label: t("card.mean.post"),
	mean: staff.averages[role],
	people: members.filter(({ knownRole }) => knownRole.role === role),
});

/**
 * Who the card can compare the member with: "no one", the average of the post
 * and everybody by known role. The user's `own` in the post come first
 * (#2252) until something is typed.
 */
function staffOptions(
	member: Member,
	members: readonly Member[],
	own: readonly OwnMember[],
	average: SearchSelectItem | undefined,
	t: Translate,
): { suggestions?: SearchSelectGroup[]; groups: SearchSelectGroup[] } {
	const nobody = { value: "", label: t("playerRadar.none") };
	const averages = average ? [average] : [];
	const byRole = (skipped: ReadonlySet<string>): SearchSelectGroup[] =>
		STAFF_ROLES.map((role) => ({
			label: t(`staff.role.${role}`),
			items: members
				.filter(
					({ id, knownRole }) => knownRole.role === role && !skipped.has(id),
				)
				.map(compareItem),
		})).filter(({ items }) => items.length);
	const groups = [
		{ items: [nobody, ...averages] },
		...byRole(new Set([member.id])),
	];
	if (!own.length) return { groups };
	return {
		groups,
		suggestions: [
			{ items: [nobody] },
			{
				label: t("playerRadar.own"),
				items: own.map(({ member: person, post }) =>
					ownItem({ kind: "staff", person }, post),
				),
			},
			...(average ? [{ label: t("card.mean.post"), items: averages }] : []),
			...byRole(new Set([member.id, ...own.map((one) => one.member.id)])),
		],
	};
}

/** The card of someone of the staff (plan 29, #2002), as a modal. */
export function StaffDialog({
	member,
	view: first = "profile",
	post,
	members,
	staff,
	trigger,
	fallback,
	onClose,
}: Opening & {
	member: Member;
	members: Member[];
	staff: Staff;
	trigger: HTMLElement | null;
	/** Gets the focus back when the trigger is gone. */
	fallback?: RefObject<HTMLElement | null> | undefined;
	onClose: () => void;
}) {
	const { t, i18n } = useTranslation();
	const career = useCareerSession();
	const club = useCareerClub();
	const [compareId, setCompareId] = useState("");
	const [view, setView] = useState<PersonView>(career ? first : "profile");
	const slot = staffSlots(
		member.team === null ? undefined : staff.positions[member.team],
		t,
	).find(({ id }) => id === member.id);
	const mean = staff.averages[member.knownRole.role];
	const average = compareId === AVERAGE ? mean : undefined;
	const rival = members.find(({ id }) => id === compareId);
	const label = t("roleAverage.group");
	const compared = average
		? { name: label }
		: rival && {
				name: rival.name,
				subject: { kind: "staff", person: rival } as const,
			};
	const attributes: Chart = {
		kind: "attributes",
		floor: ATTRIBUTE_FLOOR,
		groups: staffGroups(
			member,
			average ? { attributes: average } : rival,
			cohortOf(member, members, staff, t),
			t,
		),
		label: t("database.card.attributes"),
		reading: t("playerRadar.label", {
			handles: new Intl.ListFormat(i18n.language).format([
				member.name,
				...(compared ? [compared.name] : []),
			]),
		}),
		against: mean && t("card.mean.post"),
	};
	const row = (key: string, name: string, of: (who: Member) => ReactNode) => (
		<VersusRow
			key={key}
			label={name}
			own={of(member)}
			other={rival && of(rival)}
		/>
	);
	return (
		<PersonCard
			subject={{ kind: "staff", person: member }}
			compared={compared}
			label={t("staff.label", { handle: member.name })}
			closeLabel={t("staff.close")}
			searchLabel={t("staff.search")}
			trigger={trigger}
			fallback={fallback}
			onClose={onClose}
			options={staffOptions(
				member,
				members,
				ownStaff(member, members, staff.positions, { club, wanted: post, t }),
				mean && { value: AVERAGE, label },
				t,
			)}
			compareId={compareId}
			onCompare={setCompareId}
			views={[
				"profile",
				"attributes",
				...(career ? (["contract"] as const) : []),
			]}
			contract={
				career && (
					<CareerContract
						session={career.session}
						member={member}
						wanted={post}
						onLeave={onClose}
					/>
				)
			}
			view={view}
			onView={setView}
			attributes={attributes}
			worth={career && <StaffValue member={member} members={members} />}
			facts={
				<dl className="grid grid-cols-[160px_minmax(0,1fr)] gap-x-5 text-[16px] leading-tight">
					<Fact name={t("card.post")}>
						{slot?.label ?? t("staff.unassigned")}
					</Fact>
					<Fact name={t("card.languages")}>
						<Languages member={member} />
					</Fact>
				</dl>
			}
			below={
				<Posts member={member} current={slot?.role} weights={staff.weights} />
			}
			rows={
				<>
					{career &&
						row("value", t("market.column.value"), (who) => (
							<StaffValue member={who} members={members} plain />
						))}
					{STAFF_ROLES.map((role) =>
						row(role, t(`staff.role.${role}`), (who) => (
							<LevelFigure value={who.levels[role]} size={17} />
						)),
					)}
				</>
			}
		/>
	);
}

/** Their contract as the user's club sees it. */
function CareerContract({
	session,
	member,
	wanted,
	onLeave,
}: Pick<ComponentProps<typeof StaffContract>, "member" | "wanted"> & {
	session: number;
	onLeave: () => void;
}) {
	const navigate = useNavigate();
	const { data } = useContentDatabase(session);
	const members = useMemo(() => staffRows(data), [data]);
	return (
		<StaffContract
			// As they are now: the card can keep them as they were when opened.
			member={members.find(({ id }) => id === member.id) ?? member}
			members={members}
			positions={data?.staff?.positions ?? {}}
			wanted={wanted}
			mine={useFinances(session).data?.team}
			toPosts={() => {
				onLeave();
				void navigate({ to: "/carrera/staff" });
			}}
		/>
	);
}

const Fact = ({ name, children }: { name: string; children: ReactNode }) => (
	<div className="grid content-start gap-1.5">
		<dt className="text-[14px] text-muted leading-none">{name}</dt>
		<dd className="font-semibold">{children}</dd>
	</div>
);

function Languages({ member }: { member: Member }) {
	const { i18n } = useTranslation();
	const names = new Intl.DisplayNames(i18n.language, { type: "language" });
	const spoken = member.languages
		.map((code) => names.of(code) ?? code)
		.join(", ");
	return member.estimated?.includes("languages") ? (
		<EstimatedText>{spoken}</EstimatedText>
	) : (
		spoken
	);
}
