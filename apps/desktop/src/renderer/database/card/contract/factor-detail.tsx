import { cn } from "@rift-legends/ui-kit/lib/utils";
import { type ReactNode, useId } from "react";
import { useTranslation } from "react-i18next";
import { LeagueLogo } from "../../../assets/league-logo";
import { CountryFlag } from "../../../draft/country-flag";
import { TeamCrest } from "../../../draft/team-crest";
import { EstimatedText } from "../../../estimated-mark";
import { neighbours } from "../../../market/rivals";
import type { MarketRow } from "../../../market-rows";
import { useMoney } from "../../../money";
import { Photo, PostIcon } from "../../staff-person";
import { sentences } from "../card-groups";
import { PersonFace } from "../person-photo";
import { Amounts } from "./amounts";
import type {
	Club,
	ContractFile,
	Factor,
	Reason,
	StaffSubject,
} from "./contract-data";
import {
	aheadOf,
	doubleText,
	factorName,
	guessTexts,
	isGuessed,
	whyText,
} from "./factor-text";
import { holderOf, postIn, postName } from "./posts";

// Beside the wheel of the contract, what is lit (plan 17, F1; #1885): why it
// is for or against, and the two things it compares.

export function FactorDetail({
	file,
	reason,
}: {
	file: ContractFile;
	reason: Reason;
}) {
	const { t } = useTranslation();
	const id = useId();
	const isOffer = file.matter?.kind === "offer";
	const Compared =
		file.club &&
		(isOffer && reason.factor === "money" ? Salaries : COMPARED[reason.factor]);
	const double = doubleText(reason, file, t);
	return (
		<section
			key={reason.factor}
			aria-labelledby={id}
			className="grid content-start gap-4 transition-opacity duration-[120ms] ease-out starting:opacity-40 motion-reduce:transition-none"
		>
			<div className="grid gap-2">
				<h3 id={id} className="font-bold text-[19px] leading-none">
					{factorName(reason, file, t)}
				</h3>
				<p className="text-[15px] text-muted leading-snug">
					{whyText(reason, file, t)}
				</p>
			</div>
			{Compared && file.club && <Compared file={file} club={file.club} />}
			{double && (
				<p className="text-[14px] leading-snug">
					{sentences([double])}
					{isGuessed(file) && "*"}
				</p>
			)}
			{guessTexts(reason, file, t).map((guess) => (
				<p key={guess} className="text-[13px] text-muted leading-snug">
					{guess}
				</p>
			))}
		</section>
	);
}

type Compare = (props: { file: ContractFile; club: Club }) => ReactNode;

/** Both clubs, or the user's when he has no other. */
const Clubs: Compare = ({ file: { person, whose }, club }) => {
	const { outlook } = club;
	const { t } = useTranslation();
	const goal = (view: typeof outlook.here) =>
		view.goal && t(`contract.goal.${view.goal}`);
	return (
		<>
			{whose === "other" && person.team && outlook.now && (
				<Bar
					icon={
						<TeamCrest
							id={person.team}
							name={person.teamName}
							className="size-6"
						/>
					}
					name={person.teamName}
					value={outlook.now.teamLevel}
					note={goal(outlook.now)}
				/>
			)}
			<Bar
				icon={<TeamCrest id={club.id} name={club.name} className="size-6" />}
				name={club.name}
				value={outlook.here.teamLevel}
				note={goal(outlook.here)}
				own
			/>
		</>
	);
};

/** Their level in the post offered and that of who has it now. */
function Holders({
	file,
	person,
}: {
	file: ContractFile;
	person: StaffSubject;
}) {
	const { t } = useTranslation();
	const post = postIn(file, person);
	const holder = file.club ? holderOf(person, post) : undefined;
	return (
		<>
			<b className="flex items-center gap-2 text-[15px]">
				<PostIcon
					post={post.role}
					position={"position" in post ? post.position : undefined}
				/>
				{postName(post, t)}
			</b>
			{[person, ...(holder && holder.id !== person.id ? [holder] : [])].map(
				(one, index) => (
					<Bar
						key={one.id}
						icon={<Photo person={one} size="h-10 w-8" />}
						name={one.name}
						value={one.levels[post.role]}
						own={index === 0}
					/>
				),
			)}
		</>
	);
}

/** Him and the best of the others of his position. */
const Players: Compare = ({ file, club }) => {
	const { person: own } = file;
	const { rival } = aheadOf(file, club);
	if (own.kind === "staff") return <Holders file={file} person={own} />;
	return [own, ...(rival ? [rival] : [])].map((person, index) => (
		<Bar
			key={person.id}
			icon={
				<span
					aria-hidden="true"
					className="relative size-9 overflow-hidden bg-surface"
				>
					<PersonFace person={person} kind="player" />
				</span>
			}
			name={person.handle}
			value={person.level}
			own={index === 0}
		/>
	));
};

const Home: Compare = ({ file: { person }, club: { league } }) => {
	return (
		<span aria-hidden="true" className="flex items-center gap-3">
			{league && <LeagueLogo id={league} name={league} className="size-9" />}
			<CountryFlag country={person.nationality} className="h-6 w-9" />
		</span>
	);
};

/** His salary now and the one offered, in full: they can be close. */
const Salaries: Compare = ({ file: { person, matter } }) => {
	if (matter?.kind !== "offer") return null;
	const now = person.market.contract?.salary;
	return (
		<Amounts
			lines={[
				...(now === undefined ? [] : [{ of: "now" as const, dollars: now }]),
				{
					of: matter.received ? "theyOffer" : "youOffered",
					dollars: matter.salary,
					main: true,
				},
			]}
		/>
	);
};

/** Who earns the most like him, in his position and league. */
const Pay: Compare = ({ file: { person, rows } }) => {
	const { t } = useTranslation();
	const { short } = useMoney();
	// Of the staff, only what they are worth can be compared.
	if (person.kind === "staff") return null;
	const { league, role } = person;
	const paid = rows
		.flatMap((row) => {
			const contract = row.market?.contract;
			return contract && row.role === role && row.league === league
				? [{ row, contract }]
				: [];
		})
		.sort((a, b) => b.contract.salary - a.contract.salary);
	const isOwn = ({ row }: { row: MarketRow }) => row.id === person.id;
	if (!league || paid.length < 2 || !paid.some(isOwn)) return null;
	return (
		<ol
			aria-label={t("contract.pay.label", {
				role: t(`market.role.${role}`),
				league,
			})}
			className="grid gap-1.5"
		>
			{neighbours(paid, isOwn).map(({ row: { row, contract }, index, own }) => (
				<li
					key={row.id}
					data-own={own || undefined}
					className="grid h-12 grid-cols-[34px_48px_minmax(0,1fr)_auto] items-center gap-2 border border-transparent bg-surface/50 pr-3 pl-2 text-[15px] text-muted data-own:border-action data-own:bg-surface data-own:font-bold data-own:text-text"
				>
					<span className="font-display text-[14px]">
						{t("market.rivals.place", { place: index + 1 })}
					</span>
					<span
						aria-hidden="true"
						className="relative grid h-full place-items-center overflow-hidden"
					>
						<PersonFace person={row} kind="player" />
					</span>
					<span className="truncate">{row.handle}</span>
					<Money
						text={short(contract.salary)}
						estimated={contract.estimated.includes("salary")}
					/>
				</li>
			))}
		</ol>
	);
};

const COMPARED: Partial<Record<Factor, Compare>> = {
	money: Pay,
	ambition: Clubs,
	minutes: Players,
	home: Home,
};

/** A figure of a contract, marked when nobody published it. */
export const Money = ({
	text,
	estimated,
}: {
	text: string;
	estimated: boolean;
}) => (
	<span className="whitespace-nowrap tabular-nums">
		{estimated ? <EstimatedText>{text}</EstimatedText> : text}
	</span>
);

/** Out of 100, with who it is of. */
function Bar({
	icon,
	name,
	value,
	note,
	own = false,
}: {
	icon: ReactNode;
	name: string;
	value: number;
	note?: string | null;
	own?: boolean;
}) {
	return (
		<div className="grid grid-cols-[36px_minmax(0,1fr)] items-center gap-3">
			<span className="grid place-items-center">{icon}</span>
			<span className="grid gap-1.5">
				<span className="flex items-end justify-between gap-2 leading-none">
					<span className="text-[14px]">{name}</span>
					<b className="font-display text-[18px] tabular-nums">{value}</b>
				</span>
				<span aria-hidden="true" className="block h-1.5 bg-line">
					<i
						className={cn("block h-full", own ? "bg-action" : "bg-text")}
						style={{ width: `${value}%` }}
					/>
				</span>
				{note && (
					<span className="text-[13px] text-muted leading-none">{note}</span>
				)}
			</span>
		</div>
	);
}
