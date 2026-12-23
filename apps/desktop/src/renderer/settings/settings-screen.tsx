import { LOCALES } from "@rift-legends/i18n";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@rift-legends/ui-kit/components/select";
import {
	Tab,
	Tabs,
	TabsList,
	TabsPanel,
} from "@rift-legends/ui-kit/components/tabs";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { type ReactNode, useId } from "react";
import { useTranslation } from "react-i18next";
import { AccessibilitySettings } from "../accessibility/accessibility-settings";
import { CacheSettings } from "../assets/cache-settings";
import { ContentSettings } from "../assets/content-settings";
import { CreditsPanel } from "../credits/credits-panel";
import { CursorSettings } from "../cursor/cursor-settings";
import { DisplaySettings } from "../display/display-settings";
import { isLocale, storeLanguage } from "../language";
import { SoundSettings } from "../sound/sound-settings";
import { CurrencySettings } from "./currency-settings";
import { MatchSettings } from "./match-settings";
import { ResetSettings } from "./reset-settings";
import { ShortcutsPanel } from "./shortcuts-panel";

// Plan 32, E1: Settings as browser-style tabs. The tab lives in the route
// search, so «Volver» from another screen comes back to it.

const gutter = "px-[clamp(14px,1.35vw,28px)]";

function LanguageSettings() {
	const { t, i18n } = useTranslation();
	const titleId = useId();
	const items = LOCALES.map((value) => ({
		value,
		label: t(`language.${value}`),
	}));

	function change(value: string | null) {
		if (!isLocale(value)) return;
		void i18n.changeLanguage(value);
		document.documentElement.lang = value;
		storeLanguage(value);
	}

	return (
		<section aria-labelledby={titleId} className="max-w-[640px]">
			<h2
				id={titleId}
				className="font-bold font-display text-[clamp(16px,1.45vw,23px)] leading-[1.1] tracking-[-0.045em]"
			>
				{t("settings.language")}
			</h2>
			<Select items={items} value={i18n.language} onValueChange={change}>
				<SelectTrigger aria-label={t("settings.language")} className="mt-3">
					<SelectValue />
				</SelectTrigger>
				<SelectContent>
					{items.map(({ value, label }) => (
						<SelectItem key={value} value={value}>
							{label}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
		</section>
	);
}

const settingsPanel =
	"flex flex-col gap-[clamp(18px,2.8vh,32px)] p-[clamp(12px,1.15vw,18px)]";

/**
 * The tabs, in order. A tab appears only once it has a setting: each piece of
 * plan 32 adds its own entry here (and its `settings.tab.<value>` labels).
 */
const SETTINGS_TABS = [
	{
		value: "general",
		content: (
			<>
				<LanguageSettings />
				<CurrencySettings />
				<CursorSettings />
			</>
		),
	},
	{ value: "display", content: <DisplaySettings /> },
	{ value: "sound", content: <SoundSettings /> },
	{ value: "match", content: <MatchSettings /> },
	{ value: "accessibility", content: <AccessibilitySettings /> },
	{
		value: "data",
		content: (
			<>
				<ContentSettings />
				<CacheSettings />
				<ResetSettings />
			</>
		),
	},
	{ value: "shortcuts", content: <ShortcutsPanel /> },
	{ value: "credits", content: <CreditsPanel />, className: "p-0" },
] as const satisfies readonly {
	value: string;
	content: ReactNode;
	className?: string;
}[];

type SettingsTab = (typeof SETTINGS_TABS)[number]["value"];

export interface SettingsSearch {
	tab?: SettingsTab | undefined;
}

const isTab = (value: unknown): value is SettingsTab =>
	SETTINGS_TABS.some((tab) => tab.value === value);

/** An unknown or hidden tab opens General. */
export function parseSettingsSearch(
	search: Record<string, unknown>,
): SettingsSearch {
	// An explicit key: the root route passes the raw search through.
	return { tab: isTab(search.tab) ? search.tab : undefined };
}

export function SettingsScreen({
	search,
	onSearch,
}: {
	search: SettingsSearch;
	onSearch: (next: SettingsSearch) => void;
}) {
	const { t } = useTranslation();
	const tab = search.tab ?? "general";
	return (
		<div className="flex h-full flex-col pb-[clamp(14px,2.1vh,24px)]">
			<header className={cn(gutter, "py-[clamp(14px,2.1vh,24px)]")}>
				<h1 className="font-bold font-display text-[clamp(29px,2.5vw,48px)] uppercase leading-none tracking-heading">
					{t("shell.nav.settings")}
				</h1>
			</header>
			<Tabs
				value={tab}
				onValueChange={(next) => {
					if (isTab(next) && next !== tab) onSearch({ tab: next });
				}}
				className={cn(gutter, "flex min-h-0 flex-1 flex-col")}
			>
				<TabsList label={t("settings.tabs")}>
					{SETTINGS_TABS.map(({ value }) => (
						<Tab key={value} value={value}>
							{t(`settings.tab.${value}`)}
						</Tab>
					))}
				</TabsList>
				{SETTINGS_TABS.map(({ value, content, ...panel }) => (
					<TabsPanel
						key={value}
						value={value}
						className={cn(
							"scroll-edge min-h-0 flex-1",
							settingsPanel,
							"className" in panel && panel.className,
						)}
					>
						{content}
					</TabsPanel>
				))}
			</Tabs>
		</div>
	);
}
