import type { CareerFinances, ContentDatabase } from "@rift-legends/contracts";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { GameRoleIcon } from "../assets/game-role-icon";
import { Photo, PostIcon } from "../database/staff-person";
import { EstimatedMark } from "../estimated-mark";
import { useMoney } from "../money";
import { type Contracted, useContractYears } from "./contract-people";
import { Figure } from "./figure";

/** More people than this do not fit in one row of the smallest window. */
const ONE_ROW = 14;
/** The rows of small tiles that take the height of one of large ones. */
const ROWS = 4;

/** Who earns what, grouped by the season their contract ends (plan 30, U1). */
export function ContractsStrip({
	finances: { team, season, contracts },
	database,
}: {
	finances: CareerFinances;
	database: ContentDatabase;
}) {
	const { t } = useTranslation();
	const id = useId();
	const years = useContractYears({ team, contracts, database });
	const small = contracts.length > ONE_ROW;
	return (
		<section
			aria-labelledby={id}
			className="flex shrink-0 gap-[clamp(12px,1.3vw,24px)]"
		>
			<h2 id={id} className="sr-only">
				{t("career.finances.contracts")}
			</h2>
			{years.length === 0 && (
				<p className="text-muted">{t("career.finances.noContracts")}</p>
			)}
			{years.map(({ season: year, people }) => (
				<Year
					key={year}
					title={
						year === season
							? t("career.finances.endsNow")
							: t("career.finances.ends", { year })
					}
					now={year === season}
					people={people}
					small={small}
				/>
			))}
		</section>
	);
}

function Year({
	title,
	now,
	people,
	small,
}: {
	title: string;
	now: boolean;
	people: readonly Contracted[];
	small: boolean;
}) {
	const id = useId();
	const columns = small ? Math.ceil(people.length / ROWS) : people.length;
	return (
		// As wide as its people need, and never less than its title.
		<div
			className="grid content-start gap-2"
			style={{ flex: `${columns} 1 0` }}
		>
			<h3
				id={id}
				className={cn(
					"whitespace-nowrap font-semibold text-[15px] leading-none",
					now && "text-warn",
				)}
			>
				{title}
			</h3>
			<ul
				aria-labelledby={id}
				className="grid gap-[3px] [contain:inline-size]"
				style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
			>
				{people.map((person) => (
					<li key={person.id}>
						<Tile person={person} small={small} />
					</li>
				))}
			</ul>
		</div>
	);
}

function Tile({ person, small }: { person: Contracted; small: boolean }) {
	const { t } = useTranslation();
	const { money, short } = useMoney();
	const { name, post, icon, contract } = person;
	const estimated = (term: (typeof contract.estimated)[number]) =>
		contract.estimated.includes(term);
	const told = (
		term: (typeof contract.estimated)[number],
		text: string | number,
	) => (estimated(term) ? `${text} (${t("staff.estimatedText")})` : `${text}`);
	const badge =
		"role" in icon ? (
			<GameRoleIcon role={icon.role} size={16} />
		) : (
			<PostIcon post={icon.post} position={icon.position} />
		);
	const wage = (
		<span className="text-muted">
			<span className="relative">
				{short(contract.salary)}
				{estimated("salary") && <EstimatedMark />}
			</span>
		</span>
	);
	return (
		<Figure
			detail={{
				label: name,
				value: post,
				lines: [
					{
						key: "salary",
						label: t("career.finances.column.salary"),
						amount: told("salary", money(contract.salary)),
					},
					{
						key: "until",
						label: t("career.finances.column.until"),
						amount: told("untilSeason", contract.untilSeason),
					},
				],
			}}
			className={cn(
				"bg-panel text-[13px] leading-none",
				small
					? "flex items-center gap-1.5 pe-1"
					: "grid grid-cols-[minmax(0,1fr)] justify-items-center gap-1.5 px-1 py-[clamp(7px,1.2vh,14px)] text-center",
			)}
		>
			{small ? (
				<>
					<Photo
						person={person}
						size="h-[clamp(31px,4.4vh,46px)] w-[clamp(25px,3.5vh,37px)]"
					/>
					<span className="grid min-w-0 flex-1">
						<span className="truncate font-semibold leading-tight">{name}</span>
						<span className="flex items-center gap-1 whitespace-nowrap">
							{badge}
							{wage}
						</span>
					</span>
				</>
			) : (
				<>
					<Photo
						person={person}
						size="h-[clamp(40px,7vh,84px)] w-[clamp(32px,5.6vh,67px)]"
					/>
					<span className="flex max-w-full items-center gap-1 font-semibold">
						{badge}
						<span className="truncate leading-tight">{name}</span>
					</span>
					{wage}
				</>
			)}
		</Figure>
	);
}
