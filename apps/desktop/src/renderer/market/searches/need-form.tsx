import { type PlayerNeed, ROLES, type Role } from "@rift-legends/contracts";
import { SegmentedControl } from "@rift-legends/ui-kit/components/segmented-control";
import { Slider } from "@rift-legends/ui-kit/components/slider";
import { useTranslation } from "react-i18next";
import { GameRoleIcon } from "../../assets/game-role-icon";
import type { DatabasePlayer } from "../../database/database-filters";
import { Level } from "../../database/staff-person";
import { useMoney } from "../../money";
import { PersonCut } from "../person-cut";
import { ANY_AGE, ANY_LEVEL } from "./search-text";

// What is looked for (plan 58, L1): a position, for what and up to how much.

const PROFILES = ["winNow", "youth", "saver"] as const;
/** Past the ends of these there is no limit. */
const AGES = { min: 17, max: 32 };
const LEVELS = { min: 49, max: 99 };

/** A limit: what it is, how much, and the bar that moves it. */
function Lane({
	label,
	value,
	min,
	max,
	at,
	from = "left",
	onMove,
}: {
	label: string;
	/** As it reads. */
	value: string;
	min: number;
	max: number;
	at: number;
	/** The side the bar fills from: a least level leaves out those below. */
	from?: "left" | "right";
	onMove: (at: number) => void;
}) {
	const share = `${(100 * (at - min)) / Math.max(1, max - min)}%`;
	return (
		<div className="grid gap-1.5">
			<span className="flex items-baseline justify-between gap-3 leading-none">
				<span className="text-[14px] text-muted">{label}</span>
				<b className="font-semibold text-[16px] tabular-nums">{value}</b>
			</span>
			<Slider
				label={label}
				min={min}
				max={max}
				value={at}
				onChange={onMove}
				format={() => value}
				handle="bg-text"
				lane={
					<i
						aria-hidden="true"
						className="absolute inset-y-0 bg-action"
						style={
							from === "left"
								? { left: 0, width: share }
								: { left: share, right: 0 }
						}
					/>
				}
			/>
		</div>
	);
}

function MoneyLane({
	label,
	value,
	most,
	step: units,
	format,
	onChange,
}: {
	label: string;
	value: number;
	/** What the club has left. */
	most: number;
	step: number;
	format: (dollars: number) => string;
	onChange: (dollars: number) => void;
}) {
	const { unit } = useMoney();
	const step = units * unit;
	const max = Math.max(1, Math.ceil(most / step));
	return (
		<Lane
			label={label}
			value={format(value)}
			min={0}
			max={max}
			at={Math.min(max, Math.ceil(value / step))}
			onMove={(at) => onChange(Math.min(most, Math.round(at * step)))}
		/>
	);
}

const WIDE = "flex text-[14px] [&>label]:flex-1 [&>label>span]:px-1.5";

const Label = ({ children }: { children: string }) => (
	<span className="text-center text-[14px] text-muted leading-none">
		{children}
	</span>
);

/** Who plays there today, to know what would be better. */
function Now({ player }: { player: DatabasePlayer | undefined }) {
	const { t } = useTranslation();
	return (
		<p className="flex h-10 items-center gap-2.5 bg-surface pe-3 text-[14px] leading-none">
			{player ? (
				<>
					<PersonCut person={player} className="h-full w-10" />
					<span className="min-w-0 flex-1 truncate text-center leading-tight">
						{t("market.search.now", { player: player.handle })}
					</span>
					<Level
						value={player.level}
						className="font-bold font-display text-[20px]"
					/>
				</>
			) : (
				<span className="flex-1 ps-3 text-center text-warn">
					{t("market.search.nowNobody")}
				</span>
			)}
		</p>
	);
}

export function NeedForm({
	need,
	most,
	starterOf,
	onChange,
}: {
	need: PlayerNeed;
	most: Pick<PlayerNeed, "transfers" | "wages">;
	starterOf: (role: Role) => DatabasePlayer | undefined;
	onChange: (need: PlayerNeed) => void;
}) {
	const { t } = useTranslation();
	const { money, short } = useMoney();
	const { role, profile, transfers, wages, maxAge, minLevel } = need;
	const change = (part: Partial<PlayerNeed>) => onChange({ ...need, ...part });
	return (
		<div className="grid content-start gap-[clamp(12px,2.2vh,20px)]">
			<div className="grid gap-1.5">
				<Label>{t("market.search.role")}</Label>
				<SegmentedControl
					label={t("market.search.role")}
					value={role}
					onChange={(next) => change({ role: next })}
					className={WIDE}
					options={ROLES.map((one) => ({
						value: one,
						label: t(`market.role.${one}`),
						icon: <GameRoleIcon role={one} size={16} />,
					}))}
				/>
				<Now player={starterOf(role)} />
			</div>
			<div className="grid gap-1.5">
				<Label>{t("market.search.for")}</Label>
				<SegmentedControl
					label={t("market.search.for")}
					value={profile}
					onChange={(next) => change({ profile: next })}
					className={WIDE}
					options={PROFILES.map((one) => ({
						value: one,
						label: t(`market.search.profile.${one}`),
					}))}
				/>
			</div>
			<MoneyLane
				label={t("market.search.transfers")}
				value={transfers}
				most={most.transfers}
				step={10_000}
				format={short}
				onChange={(next) => change({ transfers: next })}
			/>
			<MoneyLane
				label={t("market.search.wages")}
				value={wages}
				most={most.wages}
				step={5_000}
				format={money}
				onChange={(next) => change({ wages: next })}
			/>
			<div className="grid grid-cols-2 gap-6">
				<Lane
					label={t("market.search.maxAge")}
					value={maxAge < ANY_AGE ? String(maxAge) : t("market.search.any")}
					{...AGES}
					at={Math.min(AGES.max, maxAge)}
					onMove={(at) => change({ maxAge: at < AGES.max ? at : ANY_AGE })}
				/>
				<Lane
					label={t("market.search.minLevel")}
					value={
						minLevel > ANY_LEVEL ? String(minLevel) : t("market.search.any")
					}
					{...LEVELS}
					from="right"
					at={Math.max(LEVELS.min, minLevel)}
					onMove={(at) =>
						change({ minLevel: at > LEVELS.min ? at : ANY_LEVEL })
					}
				/>
			</div>
		</div>
	);
}
