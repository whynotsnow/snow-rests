import { createHash } from "node:crypto";
import type { CalendarPostData } from "@/services/calendar";

export interface ArchiveCalendarData {
	schemaVersion: number;
	dataVersion: string;
	postDateMap: Record<string, CalendarPostData[]>;
	monthPostCount: Record<string, number>;
	yearSummaries: Array<{
		year: number;
		postCount: number;
		months: Array<{ month: number; postCount: number }>;
	}>;
	calendarDays: Record<string, ArchiveCalendarDay>;
	stats: {
		minYear: number;
		maxYear: number;
		earliestMonth: number;
		latestMonth: number;
	};
}

export interface ArchiveCalendarInitialSnapshot {
	schemaVersion: number;
	dataVersion: string;
	initialView: Pick<
		ArchiveCalendarInitialView,
		"year" | "month" | "todayKey"
	>;
}

export interface ArchiveCalendarDay {
	lunarMonth: string;
	lunarDay: string;
	solarTerm?: string;
}

export interface ArchiveCalendarCell {
	dateKey: string;
	day: number;
	isAdjacent: boolean;
	isWeekend: boolean;
	isToday: boolean;
	isSelected: boolean;
	hasPosts: boolean;
	postCount: number;
	ariaLabel: string;
	metaLabel: string;
}

export interface ArchiveCalendarInitialView {
	year: number;
	month: number;
	todayKey: string;
	selectedDateKey: string | null;
	cells: ArchiveCalendarCell[];
}

const solarTermNames = [
	"小寒",
	"大寒",
	"立春",
	"雨水",
	"惊蛰",
	"春分",
	"清明",
	"谷雨",
	"立夏",
	"小满",
	"芒种",
	"夏至",
	"小暑",
	"大暑",
	"立秋",
	"处暑",
	"白露",
	"秋分",
	"寒露",
	"霜降",
	"立冬",
	"小雪",
	"大雪",
	"冬至",
];

const lunarDayNames = [
	"初一",
	"初二",
	"初三",
	"初四",
	"初五",
	"初六",
	"初七",
	"初八",
	"初九",
	"初十",
	"十一",
	"十二",
	"十三",
	"十四",
	"十五",
	"十六",
	"十七",
	"十八",
	"十九",
	"二十",
	"廿一",
	"廿二",
	"廿三",
	"廿四",
	"廿五",
	"廿六",
	"廿七",
	"廿八",
	"廿九",
	"三十",
];

function solarLongitude(julianDay: number): number {
	// 按太阳视黄经求节气日期，避免固定分钟表在部分年份偏差一天。
	const centuries = (julianDay - 2451545) / 36525;
	const meanLongitude =
		280.46646 + centuries * (36000.76983 + 0.0003032 * centuries);
	const meanAnomaly =
		357.52911 + centuries * (35999.05029 - 0.0001537 * centuries);
	const anomalyRadians = (meanAnomaly * Math.PI) / 180;
	const equationOfCenter =
		Math.sin(anomalyRadians) *
			(1.914602 - centuries * (0.004817 + 0.000014 * centuries)) +
		Math.sin(2 * anomalyRadians) * (0.019993 - 0.000101 * centuries) +
		Math.sin(3 * anomalyRadians) * 0.000289;
	const omega = ((125.04 - 1934.136 * centuries) * Math.PI) / 180;
	const apparentLongitude =
		meanLongitude + equationOfCenter - 0.00569 - 0.00478 * Math.sin(omega);
	return ((apparentLongitude % 360) + 360) % 360;
}

function signedAngleDifference(angle: number, target: number): number {
	return ((((angle - target) % 360) + 540) % 360) - 180;
}

function getSolarTermDates(year: number): Map<string, string> {
	const terms = new Map<string, string>();
	const yearStart = Date.UTC(year, 0, 1);
	const dayMs = 24 * 60 * 60 * 1000;

	solarTermNames.forEach((name, index) => {
		const targetLongitude = (285 + index * 15) % 360;
		const expected = yearStart + (4 + (index * 365.2422) / 24) * dayMs;
		let low = expected - 8 * dayMs;
		let high = expected + 8 * dayMs;
		const targetAt = (timestamp: number) =>
			signedAngleDifference(
				solarLongitude(timestamp / dayMs + 2440587.5),
				targetLongitude,
			);

		if (targetAt(low) > 0 || targetAt(high) < 0) return;
		while (high - low > 60_000) {
			const middle = (low + high) / 2;
			if (targetAt(middle) < 0) low = middle;
			else high = middle;
		}

		const chinaDate = new Date((low + high) / 2 + 8 * 60 * 60 * 1000);
		const dateKey = `${chinaDate.getUTCFullYear()}-${String(chinaDate.getUTCMonth() + 1).padStart(2, "0")}-${String(chinaDate.getUTCDate()).padStart(2, "0")}`;
		terms.set(dateKey, name);
	});

	return terms;
}

function buildCalendarDays(
	minYear: number,
	maxYear: number,
): Record<string, ArchiveCalendarDay> {
	const formatter = new Intl.DateTimeFormat("zh-CN-u-ca-chinese", {
		month: "long",
		day: "numeric",
		timeZone: "Asia/Shanghai",
	});
	const days: Record<string, ArchiveCalendarDay> = {};

	for (let year = minYear; year <= maxYear; year++) {
		const solarTerms = getSolarTermDates(year);
		const yearDayCount =
			(Date.UTC(year + 1, 0, 1) - Date.UTC(year, 0, 1)) / 86_400_000;

		for (let index = 0; index < yearDayCount; index++) {
			const date = new Date(Date.UTC(year, 0, index + 1, 12));
			const dateKey = `${year}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
			const parts = formatter.formatToParts(date);
			const lunarMonth =
				parts.find((part) => part.type === "month")?.value ?? "";
			const lunarDayNumber = Number(
				parts.find((part) => part.type === "day")?.value,
			);
			days[dateKey] = {
				lunarMonth,
				lunarDay: lunarDayNames[lunarDayNumber - 1] ?? "",
				solarTerm: solarTerms.get(dateKey),
			};
		}
	}

	return days;
}

export function buildArchiveCalendarData(
	posts: CalendarPostData[],
): ArchiveCalendarData {
	const postDateMap: Record<string, CalendarPostData[]> = {};
	const monthPostCount: Record<string, number> = {};

	const currentYear = new Date().getFullYear();
	const stats = {
		minYear: currentYear,
		maxYear: currentYear,
		earliestMonth: new Date().getMonth(),
		latestMonth: new Date().getMonth(),
	};

	posts.forEach((post) => {
		const [year, monthNumber] = post.date.split("-").map(Number);
		const month = monthNumber - 1;
		const monthKey = `${year}-${month}`;

		if (!postDateMap[post.date]) postDateMap[post.date] = [];
		postDateMap[post.date].push(post);

		monthPostCount[monthKey] = (monthPostCount[monthKey] ?? 0) + 1;
	});

	if (posts.length > 0) {
		const earliest = posts.reduce((a, b) => (a.date < b.date ? a : b));
		const latest = posts.reduce((a, b) => (a.date > b.date ? a : b));
		const [earliestYear, earliestMonth] = earliest.date
			.split("-")
			.map(Number);
		const [latestYear, latestMonth] = latest.date.split("-").map(Number);
		stats.minYear = earliestYear;
		stats.maxYear = latestYear;
		stats.earliestMonth = earliestMonth - 1;
		stats.latestMonth = latestMonth - 1;
	}
	const yearSummaryMap = new Map<
		number,
		{
			year: number;
			postCount: number;
			months: Array<{ month: number; postCount: number }>;
		}
	>();
	for (const [key, postCount] of Object.entries(monthPostCount)) {
		const [year, month] = key.split("-").map(Number);
		const summary = yearSummaryMap.get(year) ?? {
			year,
			postCount: 0,
			months: [],
		};
		summary.postCount += postCount;
		summary.months.push({ month, postCount });
		yearSummaryMap.set(year, summary);
	}
	const yearSummaries = [...yearSummaryMap.values()]
		.map((summary) => ({
			...summary,
			months: summary.months.sort((a, b) => b.month - a.month),
		}))
		.sort((a, b) => b.year - a.year);
	const calendarDays = buildCalendarDays(
		Math.min(stats.minYear - 1, currentYear - 1),
		Math.max(stats.maxYear + 1, currentYear + 1),
	);
	const snapshot = {
		schemaVersion: 1,
		postDateMap,
		monthPostCount,
		yearSummaries,
		calendarDays,
		stats,
	};
	const dataVersion = createHash("sha256")
		.update(JSON.stringify(snapshot))
		.digest("hex")
		.slice(0, 16);

	return {
		dataVersion,
		...snapshot,
	};
}

export function buildArchiveCalendarInitialSnapshot(
	data: ArchiveCalendarData,
	initialView: ArchiveCalendarInitialView,
): ArchiveCalendarInitialSnapshot {
	return {
		schemaVersion: data.schemaVersion,
		dataVersion: data.dataVersion,
		initialView: {
			year: initialView.year,
			month: initialView.month,
			todayKey: initialView.todayKey,
		},
	};
}

export function buildArchiveCalendarInitialView(
	data: ArchiveCalendarData,
	params: URLSearchParams,
	now: Date = new Date(),
	labels: { yearSuffix?: string; postCountLabel?: string } = {},
): ArchiveCalendarInitialView {
	const { stats, monthPostCount, postDateMap, calendarDays } = data;
	const yearSuffix = labels.yearSuffix ?? "年";
	const postCountLabel = labels.postCountLabel ?? "篇文章";
	const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

	function isMonthInRange(year: number, month: number): boolean {
		const todayYear = now.getFullYear();
		const todayMonth = now.getMonth();
		if (
			year < Math.min(stats.minYear, todayYear) ||
			year > Math.max(stats.maxYear, todayYear) ||
			month < 0 ||
			month > 11
		)
			return false;

		let firstMonth = year === stats.minYear ? stats.earliestMonth : 0;
		let lastMonth = year === stats.maxYear ? stats.latestMonth : 11;
		if (year === todayYear) {
			if (todayYear < stats.minYear || todayYear > stats.maxYear) {
				firstMonth = 0;
				lastMonth = todayMonth;
			} else {
				firstMonth = Math.min(firstMonth, todayMonth);
				lastMonth = Math.max(lastMonth, todayMonth);
			}
		}
		return month >= firstMonth && month <= lastMonth;
	}

	function latestMonthInYear(year: number): number {
		const months = Object.keys(monthPostCount)
			.filter((key) => key.startsWith(`${year}-`))
			.map((key) => Number(key.split("-")[1]))
			.filter(
				(month) => Number.isInteger(month) && month >= 0 && month < 12,
			);
		if (months.length) return Math.max(...months);
		if (year === stats.minYear) return stats.earliestMonth;
		if (year === stats.maxYear) return stats.latestMonth;
		return 11;
	}

	const category = params.get("category");
	const tag = params.get("tag");
	const uncategorized = params.has("uncategorized");
	const query = params.get("q")?.trim().toLocaleLowerCase();
	const getPostsForDate = (dateKey: string) =>
		(postDateMap[dateKey] ?? []).filter((post) => {
			if (category && post.category?.slug !== category) return false;
			if (tag && !post.tags.some((item) => item.slug === tag))
				return false;
			if (uncategorized && post.category) return false;
			if (query) {
				const text = [
					post.title,
					post.description,
					post.category?.name,
					...post.tags.map((item) => item.name),
				]
					.filter(Boolean)
					.join(" ")
					.toLocaleLowerCase();
				if (!text.includes(query)) return false;
			}
			return true;
		});

	let year =
		now.getFullYear() >= stats.minYear && now.getFullYear() <= stats.maxYear
			? now.getFullYear()
			: stats.maxYear;
	let month = year === now.getFullYear() ? now.getMonth() : stats.latestMonth;
	const dateFilter = params.get("date");
	const monthFilter = params.get("month");
	const yearFilter = Number(params.get("year"));
	if (dateFilter && /^\d{4}-\d{2}-\d{2}$/.test(dateFilter)) {
		const [filterYear, filterMonth] = dateFilter.split("-").map(Number);
		if (isMonthInRange(filterYear, filterMonth - 1)) {
			year = filterYear;
			month = filterMonth - 1;
		}
	} else if (monthFilter && /^\d{4}-\d{2}$/.test(monthFilter)) {
		const [filterYear, filterMonth] = monthFilter.split("-").map(Number);
		if (isMonthInRange(filterYear, filterMonth - 1)) {
			year = filterYear;
			month = filterMonth - 1;
		}
	} else if (
		Number.isInteger(yearFilter) &&
		yearFilter >= Math.min(stats.minYear, now.getFullYear()) &&
		yearFilter <= Math.max(stats.maxYear, now.getFullYear())
	) {
		year = yearFilter;
		month =
			yearFilter === now.getFullYear()
				? now.getMonth()
				: latestMonthInYear(yearFilter);
	}

	const selectedDateKey =
		dateFilter &&
		/^\d{4}-\d{2}-\d{2}$/.test(dateFilter) &&
		calendarDays[dateFilter] &&
		getPostsForDate(dateFilter).length > 0
			? dateFilter
			: null;
	const firstWeekday = (new Date(year, month, 1).getDay() + 6) % 7;
	const daysInMonth = new Date(year, month + 1, 0).getDate();
	const cellCount = Math.ceil((firstWeekday + daysInMonth) / 7) * 7;
	const cells: ArchiveCalendarCell[] = [];

	for (let index = 0; index < cellCount; index++) {
		const cellDate = new Date(year, month, index - firstWeekday + 1);
		const cellYear = cellDate.getFullYear();
		const cellMonth = cellDate.getMonth();
		const day = cellDate.getDate();
		const dateKey = `${cellYear}-${String(cellMonth + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
		const dayPosts = getPostsForDate(dateKey);
		const dayInfo = calendarDays[dateKey];
		const isToday = dateKey === todayKey;
		const isSelected = selectedDateKey === dateKey;
		const isAdjacent = cellMonth !== month || cellYear !== year;
		const isWeekend = cellDate.getDay() === 0 || cellDate.getDay() === 6;
		const ariaLabel = [
			`${cellYear}${yearSuffix}${cellMonth + 1}月${day}日`,
			dayInfo?.solarTerm ??
				(dayInfo ? `农历${dayInfo.lunarMonth}${dayInfo.lunarDay}` : ""),
			dayPosts.length > 0 ? `${dayPosts.length} ${postCountLabel}` : "",
		]
			.filter(Boolean)
			.join("，");
		cells.push({
			dateKey,
			day,
			isAdjacent,
			isWeekend,
			isToday,
			isSelected,
			hasPosts: dayPosts.length > 0,
			postCount: dayPosts.length,
			ariaLabel,
			metaLabel: dayInfo?.solarTerm ?? dayInfo?.lunarDay ?? "",
		});
	}

	return { year, month, todayKey, selectedDateKey, cells };
}
