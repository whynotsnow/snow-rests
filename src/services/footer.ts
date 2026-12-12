import { siteConfig } from "@/config";
import type { ContentStore } from "@/services/core/types";
import { getContentStore } from "@/services/core/content-store";
import {
	loadBuildDatasetSnapshots,
	parseUmamiStats,
	readBuildDatasetSnapshotForRender,
	type UmamiStatsSnapshot,
} from "@/services/build-datasets";
import I18nKey from "@i18n/i18nKey";
import { i18n } from "@i18n/translation";

const DAY_IN_MS = 24 * 60 * 60 * 1000;

export type FooterStatItem = {
	id: "posts" | "words" | "running-days" | "last-update";
	label: string;
	value: number;
	formatted?: boolean;
	suffix?: string;
};

export type FooterViewModel = {
	statsLabel: string;
	stats: FooterStatItem[];
	siteStartDate: string;
	lastActivityDate: string | null;
	traffic: {
		initialStats: UmamiStatsSnapshot | null;
		pageViewsLabel: string;
		visitorsLabel: string;
		visitsLabel: string;
		loadingLabel: string;
		unavailableLabel: string;
	};
};

function daysSince(date: Date, now: Date): number {
	return Math.max(
		0,
		Math.floor((now.getTime() - date.getTime()) / DAY_IN_MS),
	);
}

function runningDaysSince(date: Date, now: Date): number {
	return Math.max(0, Math.ceil((now.getTime() - date.getTime()) / DAY_IN_MS));
}

export function buildFooterViewModel(
	store: ContentStore,
	now: Date = new Date(),
): FooterViewModel {
	const siteStartDate = siteConfig.siteStartDate || "2025-01-01";
	const startDate = new Date(siteStartDate);
	const lastActivityDate = store.stats.lastActivityAt;

	return {
		statsLabel: i18n(I18nKey.siteStats),
		siteStartDate,
		lastActivityDate: lastActivityDate?.toISOString() ?? null,
		stats: [
			{
				id: "posts",
				label: i18n(I18nKey.siteStatsPostCount),
				value: store.stats.postCount,
			},
			{
				id: "words",
				label: i18n(I18nKey.siteStatsTotalWords),
				value: store.stats.totalWords,
				formatted: true,
			},
			{
				id: "running-days",
				label: i18n(I18nKey.siteStatsRunningDays),
				value: runningDaysSince(startDate, now),
				suffix: i18n(I18nKey.siteStatsDays).replace("{days}", ""),
			},
			{
				id: "last-update",
				label: i18n(I18nKey.siteStatsLastUpdate),
				value: lastActivityDate ? daysSince(lastActivityDate, now) : 0,
				suffix: i18n(I18nKey.siteStatsDaysAgo).replace("{days}", ""),
			},
		],
		traffic: {
			initialStats: null,
			pageViewsLabel: i18n(I18nKey.profileStatsPageViews),
			visitorsLabel: i18n(I18nKey.profileStatsVisitors),
			visitsLabel: i18n(I18nKey.profileStatsVisits),
			loadingLabel: i18n(I18nKey.profileStatsLoading),
			unavailableLabel: i18n(I18nKey.profileStatsUnavailable),
		},
	};
}

export async function getFooterViewModel(): Promise<FooterViewModel> {
	const [store, datasets] = await Promise.all([
		getContentStore(),
		loadBuildDatasetSnapshots([]),
	]);
	const site = datasets.enabled
		? datasets.site
		: (await readBuildDatasetSnapshotForRender()).site;
	const model = buildFooterViewModel(store);
	model.traffic.initialStats = parseUmamiStats(site["umami-stats"]?.value);
	model.traffic.loadingLabel = i18n(I18nKey.profileStatsLoading);
	return model;
}
