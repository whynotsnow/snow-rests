import type {
	ArchiveCalendarDay,
	ArchiveCalendarData,
	ArchiveCalendarInitialSnapshot,
} from "@/services/archive-calendar";
import { navigateToPage } from "@/utils/navigation-utils";
import { onPageLifecycle } from "@/utils/page-lifecycle";

interface ArchiveCalendarConfig {
	yearSuffix: string;
	postCountLabel: string;
	monthNames: string[];
	archivesUrl: string;
	dataUrl: string;
	dataVersion: string;
	todayLabel: string;
	initialSnapshot: ArchiveCalendarInitialSnapshot;
}

const DATA_ID = "calendar-widget-data";
const CALENDAR_SCHEMA_VERSION = 1;
let activeController: AbortController | undefined;
let activeFallbackController: AbortController | undefined;
let activeWidget: HTMLElement | undefined;
let activeArchivePath: string | undefined;
let pendingCalendarFocus: (() => void) | undefined;
const calendarResumeStates = new Map<
	string,
	{ period: string; focusDate?: string; focusId?: string }
>();

function rememberCalendarState(): void {
	const widget = activeWidget;
	const grid = widget?.querySelector<HTMLElement>("#calendar-grid");
	const period = grid?.dataset.renderedPeriod;
	if (!widget || !period || !activeArchivePath) return;
	const active = document.activeElement;
	const activeInsideCalendar =
		active instanceof HTMLElement && widget.contains(active);
	const day =
		activeInsideCalendar && active instanceof HTMLElement
			? active.closest<HTMLElement>(".archive-calendar__day[data-date]")
			: null;
	const previous = calendarResumeStates.get(activeArchivePath);
	const focusDate = activeInsideCalendar
		? day?.dataset.date
		: previous?.focusDate;
	const focusId = activeInsideCalendar
		? active instanceof HTMLElement && active.id
			? active.id
			: undefined
		: previous?.focusId;
	calendarResumeStates.set(activeArchivePath, {
		period,
		...(focusDate ? { focusDate } : {}),
		...(focusId ? { focusId } : {}),
	});
}

function readCalendarConfig(): ArchiveCalendarConfig | null {
	const dataElement = document.getElementById(DATA_ID);
	if (!dataElement?.textContent) return null;

	try {
		return JSON.parse(dataElement.textContent) as ArchiveCalendarConfig;
	} catch (error) {
		console.error("Failed to parse calendar widget data:", error);
		return null;
	}
}

function escapeHtml(value: string): string {
	return value.replace(
		/[&<>"']/g,
		(character) =>
			({
				"&": "&amp;",
				"<": "&lt;",
				">": "&gt;",
				'"': "&quot;",
				"'": "&#39;",
			})[character]!,
	);
}

function formatDateKey(dateKey: string, yearSuffix: string): string {
	const [year, month, day] = dateKey.split("-").map(Number);
	return `${year}${yearSuffix}${month}月${day}日`;
}

function getLocalDateKey(date: Date): string {
	return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function updateStaticTodayMarker(
	widget: HTMLElement,
	previousTodayKey: string,
	date: Date,
	todayLabel: string,
	monthNames: string[],
	yearSuffix: string,
): void {
	const grid = widget.querySelector<HTMLElement>("#calendar-grid");
	if (!grid) return;
	const todayKey = getLocalDateKey(date);
	if (previousTodayKey === todayKey) return;

	const cells = Array.from(
		grid.querySelectorAll<HTMLButtonElement>(".archive-calendar__day"),
	);
	cells.forEach((cell) => {
		if (cell.dataset.date === previousTodayKey) {
			cell.classList.remove("is-today", "is-today-updated");
			cell.removeAttribute("aria-current");
			cell.querySelector(".archive-calendar__today-label")?.remove();
		}
	});
	const todayCell = cells.find((cell) => cell.dataset.date === todayKey);
	if (todayCell) {
		todayCell.classList.add("is-today", "is-today-updated");
		todayCell.setAttribute("aria-current", "date");
		const side = todayCell.querySelector<HTMLElement>(
			".archive-calendar__day-side",
		);
		if (side && !side.querySelector(".archive-calendar__today-label")) {
			const label = document.createElement("span");
			label.className = "archive-calendar__today-label";
			label.textContent = todayLabel;
			side.prepend(label);
		}
		window.setTimeout(
			() => todayCell.classList.remove("is-today-updated"),
			700,
		);
	}
	grid.dataset.renderedToday = todayKey;

	const locale = document.documentElement.lang || "zh-CN";
	const todayDate = widget.querySelector<HTMLElement>("#calendar-today-date");
	const todayWeekday = widget.querySelector<HTMLElement>(
		"#calendar-today-weekday",
	);
	if (todayDate)
		todayDate.textContent =
			yearSuffix === "年"
				? `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`
				: `${monthNames[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
	if (todayWeekday)
		todayWeekday.textContent = new Intl.DateTimeFormat(locale, {
			weekday: "long",
		}).format(date);
}

function initStaticCalendarFallback(
	widget: HTMLElement,
	config: ArchiveCalendarConfig,
	signal: AbortSignal,
): void {
	const grid = widget.querySelector<HTMLElement>("#calendar-grid");
	if (!grid) return;
	widget
		.querySelectorAll<HTMLButtonElement>("#prev-month-btn, #next-month-btn")
		.forEach((button) => (button.disabled = true));
	widget
		.querySelectorAll<HTMLSelectElement>(
			"#calendar-year-select, #calendar-month-select",
		)
		.forEach((select) => (select.disabled = true));

	grid.addEventListener(
		"click",
		(event) => {
			const target = event.target;
			if (!(target instanceof Element)) return;
			const button = target.closest<HTMLButtonElement>(
				".archive-calendar__day:not(:disabled)",
			);
			const dateKey = button?.dataset.date;
			if (!dateKey) return;
			const current = new URLSearchParams(window.location.search);
			const params = new URLSearchParams();
			for (const key of ["category", "tag", "uncategorized", "q"]) {
				const value = current.get(key);
				if (value !== null) params.set(key, value);
			}
			params.set("date", dateKey);
			navigateToPage(`${config.archivesUrl}?${params.toString()}`);
		},
		{ signal },
	);
	widget
		.querySelector<HTMLButtonElement>("#calendar-today-btn")
		?.addEventListener("click", () => navigateToPage(config.archivesUrl), {
			signal,
		});
}

export async function initArchiveCalendar(): Promise<void> {
	const widget = document.getElementById("calendar-widget");
	if (!widget) {
		activeController?.abort();
		activeFallbackController?.abort();
		activeController = undefined;
		activeFallbackController = undefined;
		activeWidget = undefined;
		activeArchivePath = undefined;
		pendingCalendarFocus = undefined;
		return;
	}
	const shellConfig = readCalendarConfig();
	if (!shellConfig) return;
	if (
		activeWidget === widget &&
		activeController &&
		!activeController.signal.aborted
	)
		return;
	activeController?.abort();
	activeFallbackController?.abort();
	widget.dataset.calendarReady = "false";
	widget.dataset.calendarInitialReady = "false";
	delete widget.dataset.calendarDataError;
	delete widget.dataset.calendarFallback;
	const fallbackStatus = widget.querySelector<HTMLElement>(
		"#calendar-fallback-status",
	);
	if (fallbackStatus) fallbackStatus.hidden = true;
	widget
		.querySelectorAll<HTMLButtonElement>("#prev-month-btn, #next-month-btn")
		.forEach((button) => (button.disabled = false));
	widget
		.querySelectorAll<HTMLSelectElement>(
			"#calendar-year-select, #calendar-month-select",
		)
		.forEach((select) => (select.disabled = false));

	const controller = new AbortController();
	activeController = controller;
	activeWidget = widget;
	activeArchivePath = new URL(shellConfig.archivesUrl, window.location.origin)
		.pathname;
	const { signal } = controller;
	const initialSnapshot = shellConfig.initialSnapshot;
	if (
		initialSnapshot?.schemaVersion !== CALENDAR_SCHEMA_VERSION ||
		initialSnapshot.dataVersion !== shellConfig.dataVersion ||
		!initialSnapshot.initialView?.todayKey
	) {
		widget.dataset.calendarDataError = "true";
		if (fallbackStatus) fallbackStatus.hidden = false;
		widget.dataset.calendarFallback = "static";
		initStaticCalendarFallback(widget, shellConfig, signal);
		widget.dataset.calendarInitialReady = "true";
		widget.dataset.calendarReady = "true";
		return;
	}
	const fallbackController = new AbortController();
	activeFallbackController = fallbackController;
	initStaticCalendarFallback(widget, shellConfig, fallbackController.signal);
	updateStaticTodayMarker(
		widget,
		initialSnapshot.initialView.todayKey,
		new Date(),
		shellConfig.todayLabel,
		shellConfig.monthNames,
		shellConfig.yearSuffix,
	);
	let renderedStaticTodayKey = getLocalDateKey(new Date());
	const todayRefreshState: { refreshLoaded?: () => void } = {};
	const refreshToday = () => {
		if (signal.aborted || !widget.isConnected) return;
		if (todayRefreshState.refreshLoaded) {
			todayRefreshState.refreshLoaded();
			return;
		}
		const date = new Date();
		updateStaticTodayMarker(
			widget,
			renderedStaticTodayKey,
			date,
			shellConfig.todayLabel,
			shellConfig.monthNames,
			shellConfig.yearSuffix,
		);
		renderedStaticTodayKey = getLocalDateKey(date);
	};
	window.addEventListener("pageshow", refreshToday, { signal });
	document.addEventListener(
		"visibilitychange",
		() => {
			if (document.visibilityState === "visible") refreshToday();
		},
		{ signal },
	);
	widget.dataset.calendarInitialReady = "true";
	let calendarData: ArchiveCalendarData;
	try {
		const response = await fetch(shellConfig.dataUrl, {
			signal,
			cache: "no-cache",
		});
		if (!response.ok)
			throw new Error(`Calendar data request failed: ${response.status}`);
		calendarData = (await response.json()) as ArchiveCalendarData;
		if (
			calendarData.schemaVersion !== CALENDAR_SCHEMA_VERSION ||
			!calendarData.dataVersion ||
			!calendarData.stats ||
			!calendarData.postDateMap
		)
			throw new Error("Calendar data payload is incomplete.");
		if (calendarData.dataVersion !== shellConfig.dataVersion)
			throw new Error(
				"Calendar data version does not match the page snapshot.",
			);
	} catch (error) {
		if (signal.aborted) return;
		widget.dataset.calendarDataError = "true";
		widget.dataset.calendarFallback = "static";
		if (fallbackStatus) fallbackStatus.hidden = false;
		console.error("Failed to load archive calendar data:", error);
		widget.dataset.calendarReady = "true";
		return;
	}
	if (signal.aborted || activeController !== controller) return;
	activeFallbackController?.abort();
	activeFallbackController = undefined;
	delete widget.dataset.calendarFallback;
	if (fallbackStatus) fallbackStatus.hidden = true;
	widget
		.querySelectorAll<HTMLButtonElement>("#prev-month-btn, #next-month-btn")
		.forEach((button) => (button.disabled = false));
	widget
		.querySelectorAll<HTMLSelectElement>(
			"#calendar-year-select, #calendar-month-select",
		)
		.forEach((select) => (select.disabled = false));
	const { yearSuffix, postCountLabel, monthNames, archivesUrl, todayLabel } =
		shellConfig;
	const { stats, postDateMap, monthPostCount, yearSummaries, calendarDays } =
		calendarData;
	let today = new Date();
	let todayKey = getLocalDateKey(today);
	let todayMarkerNeedsAnimation = false;

	function isMonthInRange(year: number, month: number): boolean {
		const todayYear = today.getFullYear();
		const todayMonth = today.getMonth();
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

	function getPeriodSummary(year: number) {
		return yearSummaries.find((item) => item.year === year);
	}

	function seasonForMonth(
		month: number,
	): "spring" | "summer" | "autumn" | "winter" {
		return month >= 2 && month <= 4
			? "spring"
			: month >= 5 && month <= 7
				? "summer"
				: month >= 8 && month <= 10
					? "autumn"
					: "winter";
	}

	function getPostsForDate(
		dateKey: string,
	): ArchiveCalendarData["postDateMap"][string] {
		const params = new URLSearchParams(window.location.search);
		const category = params.get("category");
		const tag = params.get("tag");
		const uncategorized = params.has("uncategorized");
		const query = params.get("q")?.trim().toLocaleLowerCase();
		return (postDateMap[dateKey] ?? []).filter((post) => {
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
	}

	const initialParams = new URLSearchParams(window.location.search);
	let currentYear = today.getFullYear();
	let currentMonth = today.getMonth();
	const dateFilter = initialParams.get("date");
	const monthFilter = initialParams.get("month");
	const yearFilter = Number(initialParams.get("year"));
	if (dateFilter && /^\d{4}-\d{2}-\d{2}$/.test(dateFilter)) {
		const [year, month] = dateFilter.split("-").map(Number);
		if (isMonthInRange(year, month - 1)) {
			currentYear = year;
			currentMonth = month - 1;
		}
	} else if (monthFilter && /^\d{4}-\d{2}$/.test(monthFilter)) {
		const [year, month] = monthFilter.split("-").map(Number);
		if (isMonthInRange(year, month - 1)) {
			currentYear = year;
			currentMonth = month - 1;
		}
	} else if (
		Number.isInteger(yearFilter) &&
		yearFilter >= Math.min(stats.minYear, today.getFullYear()) &&
		yearFilter <= Math.max(stats.maxYear, today.getFullYear())
	) {
		currentYear = yearFilter;
		currentMonth =
			yearFilter === today.getFullYear()
				? today.getMonth()
				: latestMonthInYear(yearFilter);
	}
	const archivesPath = new URL(
		shellConfig.archivesUrl,
		window.location.origin,
	).pathname;
	const resumeState = calendarResumeStates.get(archivesPath);
	if (
		resumeState &&
		!initialParams.has("date") &&
		!initialParams.has("month") &&
		!initialParams.has("year")
	) {
		const [resumeYear, resumeMonth] = resumeState.period
			.split("-")
			.map(Number);
		if (
			Number.isInteger(resumeYear) &&
			Number.isInteger(resumeMonth) &&
			isMonthInRange(resumeYear, resumeMonth)
		) {
			currentYear = resumeYear;
			currentMonth = resumeMonth;
		}
	}
	let selectedDateKey =
		dateFilter &&
		/^\d{4}-\d{2}-\d{2}$/.test(dateFilter) &&
		calendarDays[dateFilter] &&
		getPostsForDate(dateFilter).length > 0
			? dateFilter
			: null;
	let activeTrigger: HTMLButtonElement | null = null;

	const dom = {
		previous: document.getElementById(
			"prev-month-btn",
		) as HTMLButtonElement | null,
		next: document.getElementById(
			"next-month-btn",
		) as HTMLButtonElement | null,
		latest: document.getElementById(
			"calendar-today-btn",
		) as HTMLButtonElement | null,
		seasonWatermark: document.getElementById("calendar-season-watermark"),
		todayFlower: document.getElementById("calendar-today-flower"),
		todaySeason: document.getElementById("calendar-today-season"),
		currentPeriod: document.getElementById("calendar-current-period"),
		yearSelect: document.getElementById(
			"calendar-year-select",
		) as HTMLSelectElement | null,
		monthSelect: document.getElementById(
			"calendar-month-select",
		) as HTMLSelectElement | null,
		todayDate: document.getElementById("calendar-today-date"),
		todayWeekday: document.getElementById("calendar-today-weekday"),
		todayLunar: document.getElementById("calendar-today-lunar"),
		todayTerm: document.getElementById("calendar-today-term"),
		yearSummary: document.getElementById("calendar-year-summary"),
		yearSummaryShell: document.querySelector(
			".archive-calendar__year-summary-shell",
		),
		yearScrollPrevious: document.getElementById(
			"calendar-year-scroll-previous",
		) as HTMLButtonElement | null,
		yearScrollNext: document.getElementById(
			"calendar-year-scroll-next",
		) as HTMLButtonElement | null,
		monthSummary: document.getElementById("calendar-month-summary"),
		summaryYear: document.getElementById("calendar-summary-year"),
		summaryTotal: document.getElementById("calendar-summary-total"),
		grid: document.getElementById("calendar-grid"),
		tooltip: document.getElementById(
			"calendar-tooltip",
		) as HTMLElement | null,
		tooltipTitle: document.getElementById("calendar-tooltip-title"),
		tooltipLunar: document.getElementById("calendar-tooltip-lunar"),
		tooltipTerm: document.getElementById("calendar-tooltip-term"),
		tooltipPosts: document.getElementById("calendar-tooltip-posts"),
		tooltipClose: document.getElementById("calendar-tooltip-close"),
		dayLink: document.getElementById(
			"calendar-day-archive-link",
		) as HTMLAnchorElement | null,
	};
	if (Object.values(dom).some((element) => !element)) return;
	const yearStart = Math.min(stats.minYear, today.getFullYear());
	const yearEnd = Math.max(stats.maxYear, today.getFullYear());
	dom.yearSelect!.replaceChildren(
		...Array.from({ length: yearEnd - yearStart + 1 }, (_, index) => {
			const year = yearEnd - index;
			return new Option(
				yearSuffix === "年" ? `${year}年` : String(year),
				String(year),
			);
		}),
	);
	const postIconMarkup =
		document.querySelector<HTMLElement>(".archive-calendar__post-mark-icon")
			?.innerHTML ?? "";
	const tooltipHome = dom.tooltip!.parentElement;
	const calendarStyles = window.getComputedStyle(
		widget.querySelector<HTMLElement>(".archive-calendar") ?? widget,
	);
	[
		"--archive-calendar-ui-size",
		"--archive-calendar-caption-size",
		"--archive-calendar-line",
		"--archive-calendar-muted",
		"--archive-calendar-secondary",
		"--archive-calendar-disabled",
		"--archive-calendar-soft-fill",
	].forEach((property) => {
		dom.tooltip!.style.setProperty(
			property,
			calendarStyles.getPropertyValue(property).trim(),
		);
	});
	document.body.append(dom.tooltip!);
	signal.addEventListener(
		"abort",
		() => {
			dom.tooltip!.hidden = true;
			tooltipHome?.append(dom.tooltip!);
		},
		{
			once: true,
		},
	);

	const locale = document.documentElement.lang || "zh-CN";
	function updateTodayDetails(): void {
		const todayInfo = calendarDays[todayKey];
		dom.todayDate!.textContent =
			yearSuffix === "年"
				? `${today.getFullYear()}年${today.getMonth() + 1}月${today.getDate()}日`
				: `${monthNames[today.getMonth()]} ${today.getDate()}, ${today.getFullYear()}`;
		dom.todayWeekday!.textContent = new Intl.DateTimeFormat(locale, {
			weekday: "long",
		}).format(today);
		dom.todayLunar!.textContent =
			todayInfo?.lunarMonth && todayInfo.lunarDay
				? `${todayInfo.lunarMonth}${todayInfo.lunarDay}`
				: "农历信息暂不可用";
		dom.todayTerm!.textContent = todayInfo?.solarTerm ?? "";
		dom.todayTerm!.hidden = !todayInfo?.solarTerm;
		const todaySeason = seasonForMonth(today.getMonth());
		dom.todayFlower!.classList.remove(
			"is-spring",
			"is-summer",
			"is-autumn",
			"is-winter",
		);
		dom.todayFlower!.classList.add(`is-${todaySeason}`);
		dom.todaySeason!.classList.remove(
			"is-spring",
			"is-summer",
			"is-autumn",
			"is-winter",
		);
		dom.todaySeason!.classList.add(`is-${todaySeason}`);
		dom.todaySeason!.textContent = {
			spring: "春",
			summer: "夏",
			autumn: "秋",
			winter: "冬",
		}[todaySeason];
	}
	updateTodayDetails();

	function updateControls(): void {
		const season = seasonForMonth(currentMonth);
		dom.seasonWatermark!.classList.remove(
			"is-spring",
			"is-summer",
			"is-autumn",
			"is-winter",
		);
		dom.seasonWatermark!.classList.add(`is-${season}`);
		dom.currentPeriod!.textContent =
			yearSuffix === "年"
				? `${currentYear}年${currentMonth + 1}月`
				: `${monthNames[currentMonth]} ${currentYear}`;
		dom.yearSelect!.value = String(currentYear);
		dom.monthSelect!.value = String(currentMonth);
		Array.from(dom.monthSelect!.options).forEach((option) => {
			option.disabled = !isMonthInRange(
				currentYear,
				Number(option.value),
			);
		});
		dom.previous!.disabled = !isMonthInRange(
			currentMonth === 0 ? currentYear - 1 : currentYear,
			currentMonth === 0 ? 11 : currentMonth - 1,
		);
		dom.next!.disabled = !isMonthInRange(
			currentMonth === 11 ? currentYear + 1 : currentYear,
			currentMonth === 11 ? 0 : currentMonth + 1,
		);
	}

	function renderPeriodSummary(): void {
		const summary = getPeriodSummary(currentYear);
		dom.summaryYear!.textContent = String(currentYear);
		dom.summaryTotal!.textContent = `全年 ${summary?.postCount ?? 0} 篇`;
		const activeParams = new URLSearchParams(window.location.search);
		const activeMonth =
			activeParams.get("month") || activeParams.get("date")?.slice(0, 7);

		dom.yearSummary!.querySelectorAll<HTMLButtonElement>(
			"[data-year]",
		).forEach((link) => {
			const year = Number(link.dataset.year);
			const isActive = year === currentYear;
			const yearData = getPeriodSummary(year);
			const count = link.querySelector("span");
			if (count && yearData)
				count.textContent = `${yearData.postCount} 篇`;
			link.classList.toggle("is-active", isActive);
			link.setAttribute("aria-pressed", String(isActive));
		});

		if (!summary) {
			dom.monthSummary!.innerHTML = `<p class="archive-calendar__summary-empty">${currentYear} 年暂无文章更新</p>`;
			updateYearScrollState();
			return;
		}
		dom.monthSummary!.innerHTML = summary.months
			.map(({ month, postCount: count }) => {
				const key = `${currentYear}-${String(month + 1).padStart(2, "0")}`;
				const isActive = activeMonth === key;
				const monthLabel =
					yearSuffix === "年"
						? `${month + 1}月`
						: `${monthNames[month] ?? `${month + 1}`}`;
				const maxMonthCount = Math.max(
					...summary.months.map((item) => item.postCount),
					1,
				);
				const progress = Math.max(
					12,
					Math.round((count / maxMonthCount) * 100),
				);
				const fullMonthLabel =
					yearSuffix === "年"
						? `${currentYear}年${month + 1}月`
						: `${monthNames[month] ?? `${month + 1}`} ${currentYear}`;
				return `<a class="archive-calendar__month-link${isActive ? " is-active" : ""}" data-month="${key}" href="${escapeHtml(`${archivesUrl}?month=${key}`)}" aria-label="${escapeHtml(`${fullMonthLabel}，${count} 篇文章`)}"${isActive ? ' aria-current="page"' : ""}><span>${escapeHtml(monthLabel)}</span><span class="archive-calendar__month-count-label">${count} 篇</span><span class="archive-calendar__month-meter" aria-hidden="true"><i style="width:${progress}%"></i></span></a>`;
			})
			.join("");
		updateYearScrollState();
	}

	function updateYearScrollState(): void {
		const yearList = dom.yearSummary!;
		const maxScroll = yearList.scrollWidth - yearList.clientWidth;
		const hasOverflow = maxScroll > 1;
		const hasPrevious = yearList.scrollLeft > 1;
		const hasNext = hasOverflow && maxScroll - yearList.scrollLeft > 1;
		dom.yearSummaryShell!.classList.toggle("has-overflow", hasOverflow);
		dom.yearSummaryShell!.classList.toggle("has-previous", hasPrevious);
		dom.yearSummaryShell!.classList.toggle("has-next", hasNext);
		dom.yearScrollPrevious!.hidden = !hasPrevious;
		dom.yearScrollNext!.hidden = !hasNext;
	}

	function scrollYearList(direction: -1 | 1): void {
		const list = dom.yearSummary!;
		const cards = Array.from(
			list.querySelectorAll<HTMLElement>(".archive-calendar__year-link"),
		);
		const firstCard = cards[0];
		if (!firstCard) return;

		const listRect = list.getBoundingClientRect();
		const firstCardRect = firstCard.getBoundingClientRect();
		const cardWidth = firstCardRect.width;
		const gap =
			Number.parseFloat(window.getComputedStyle(list).columnGap) || 0;
		const stride = cardWidth + gap;
		const firstCardStart =
			list.scrollLeft + firstCardRect.left - listRect.left;
		const currentIndex = Math.round(
			(list.scrollLeft - firstCardStart) / stride,
		);
		const targetIndex = Math.max(
			0,
			Math.min(cards.length - 1, currentIndex + direction),
		);
		const targetLeft = firstCardStart + targetIndex * stride;
		const behavior = window.matchMedia("(prefers-reduced-motion: reduce)")
			.matches
			? "auto"
			: "smooth";
		list.scrollTo({ left: targetLeft, behavior });
	}

	function applyPeriodFilter(key: "year" | "month", value: string): void {
		const nextUrl = new URL(window.location.href);
		nextUrl.searchParams.delete("date");
		nextUrl.searchParams.delete("month");
		nextUrl.searchParams.delete("year");
		nextUrl.searchParams.set(key, value);
		navigateToPage(`${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}`);
	}

	function closeTooltip(restoreFocus = false): void {
		const trigger = activeTrigger;
		selectedDateKey = null;
		dom.tooltip!.hidden = true;
		dom.tooltip!.classList.remove("is-above", "is-right", "is-left");
		dom.grid!.querySelectorAll<HTMLButtonElement>(
			".archive-calendar__day.is-selected",
		).forEach((button) => {
			button.classList.remove("is-selected");
			button.setAttribute("aria-pressed", "false");
			button.setAttribute("aria-expanded", "false");
			button.removeAttribute("aria-describedby");
		});
		activeTrigger = null;
		if (restoreFocus && trigger?.isConnected)
			trigger.focus({ preventScroll: true });
	}

	function placeTooltip(dateKey: string): void {
		const trigger = dom.grid!.querySelector<HTMLButtonElement>(
			`[data-date="${dateKey}"]`,
		);
		if (!trigger) return;
		const triggerRect = trigger.getBoundingClientRect();
		const margin = 8;
		const gap = 10;
		const viewportWidth = document.documentElement.clientWidth;
		const viewportHeight = window.innerHeight;
		dom.tooltip!.hidden = false;
		dom.tooltip!.style.visibility = "hidden";
		dom.tooltip!.style.width = `${Math.max(1, Math.min(320, viewportWidth - margin * 2))}px`;
		dom.tooltip!.style.maxHeight = `${Math.max(1, viewportHeight - margin * 2)}px`;
		const tooltipWidth = dom.tooltip!.offsetWidth;
		const tooltipHeight = dom.tooltip!.offsetHeight;
		const spaceBelow = viewportHeight - triggerRect.bottom - gap - margin;
		const spaceAbove = triggerRect.top - gap - margin;
		const spaceRight = viewportWidth - triggerRect.right - gap - margin;
		const spaceLeft = triggerRect.left - gap - margin;
		const canFitSide = (space: number) =>
			space >= Math.min(tooltipWidth, 240);
		let placement: "bottom" | "right" | "left" | "top";
		if (spaceBelow >= tooltipHeight) placement = "bottom";
		else if (canFitSide(spaceRight)) placement = "right";
		else if (canFitSide(spaceLeft)) placement = "left";
		else if (spaceAbove >= tooltipHeight) placement = "top";
		else {
			const candidates = [
				{ placement: "bottom" as const, space: spaceBelow },
				{
					placement: "right" as const,
					space: canFitSide(spaceRight)
						? viewportHeight - margin * 2
						: 0,
				},
				{
					placement: "left" as const,
					space: canFitSide(spaceLeft)
						? viewportHeight - margin * 2
						: 0,
				},
				{ placement: "top" as const, space: spaceAbove },
			].sort((first, second) => second.space - first.space);
			placement = candidates[0]!.placement;
		}
		if (placement === "right")
			dom.tooltip!.style.width = `${Math.min(tooltipWidth, spaceRight)}px`;
		if (placement === "left")
			dom.tooltip!.style.width = `${Math.min(tooltipWidth, spaceLeft)}px`;
		const isSide = placement === "right" || placement === "left";
		const availableHeight = isSide
			? viewportHeight - margin * 2
			: placement === "bottom"
				? spaceBelow
				: spaceAbove;
		dom.tooltip!.style.maxHeight = `${Math.max(1, Math.min(viewportHeight - margin * 2, availableHeight))}px`;
		const placedWidth = dom.tooltip!.offsetWidth;
		const measuredHeight = dom.tooltip!.offsetHeight;
		let left = triggerRect.left + triggerRect.width / 2 - placedWidth / 2;
		let top = triggerRect.bottom + gap;
		if (placement === "top") top = triggerRect.top - measuredHeight - gap;
		if (placement === "right") {
			left = triggerRect.right + gap;
			top = triggerRect.top + triggerRect.height / 2 - measuredHeight / 2;
		}
		if (placement === "left") {
			left = triggerRect.left - placedWidth - gap;
			top = triggerRect.top + triggerRect.height / 2 - measuredHeight / 2;
		}
		left = Math.max(
			margin,
			Math.min(left, viewportWidth - placedWidth - margin),
		);
		top = Math.max(
			margin,
			Math.min(top, viewportHeight - measuredHeight - margin),
		);
		dom.tooltip!.style.left = `${left}px`;
		dom.tooltip!.style.top = `${top}px`;
		dom.tooltip!.style.setProperty(
			"--archive-calendar-tooltip-arrow-x",
			`${Math.max(12, Math.min(triggerRect.left + triggerRect.width / 2 - left, placedWidth - 12))}px`,
		);
		dom.tooltip!.style.setProperty(
			"--archive-calendar-tooltip-arrow-y",
			`${Math.max(12, Math.min(triggerRect.top + triggerRect.height / 2 - top, measuredHeight - 12))}px`,
		);
		dom.tooltip!.classList.toggle("is-above", placement === "top");
		dom.tooltip!.classList.toggle("is-right", placement === "right");
		dom.tooltip!.classList.toggle("is-left", placement === "left");
		dom.tooltip!.style.visibility = "visible";
	}

	function renderTooltip(dateKey: string, info?: ArchiveCalendarDay): void {
		const dayPosts = getPostsForDate(dateKey);
		const [, month, day] = dateKey.split("-").map(Number);
		const fullDate = formatDateKey(dateKey, yearSuffix);
		dom.tooltipTitle!.textContent = fullDate;
		dom.tooltipLunar!.textContent = info
			? `${info.lunarMonth}${info.lunarDay}`
			: "农历信息暂不可用";
		dom.tooltipTerm!.textContent = info?.solarTerm ?? "";
		(dom.tooltipTerm as HTMLElement).hidden = !info?.solarTerm;
		dom.tooltipPosts!.innerHTML = dayPosts.length
			? dayPosts
					.map(
						(post) => `
				<article class="archive-calendar__tooltip-post">
					<a href="${escapeHtml(post.url)}">${escapeHtml(post.title)}</a>
					<p>${escapeHtml(post.description)}</p>
					<span class="archive-calendar__tooltip-meta">${post.category ? `${escapeHtml(post.category.name)} · ` : ""}${post.minutes} 分钟阅读</span>
				</article>
			`,
					)
					.join("")
			: "";
		dom.tooltipPosts!.hidden = dayPosts.length === 0;
		const dailyUrl = new URL(archivesUrl, window.location.origin);
		const dailyParams = new URLSearchParams(window.location.search);
		dailyParams.delete("year");
		dailyParams.delete("month");
		dailyParams.set("date", dateKey);
		dailyUrl.search = dailyParams.toString();
		dailyUrl.hash = "archive-timeline";
		dom.dayLink!.href = `${dailyUrl.pathname}${dailyUrl.search}${dailyUrl.hash}`;
		dom.dayLink!.innerHTML = `<span>查看 ${month} 月 ${day} 日归档</span><span aria-hidden="true">→</span>`;
		activeTrigger = dom.grid!.querySelector<HTMLButtonElement>(
			`[data-date="${dateKey}"]`,
		);
		activeTrigger?.setAttribute("aria-expanded", "true");
		activeTrigger?.setAttribute("aria-describedby", "calendar-tooltip");
		placeTooltip(dateKey);
	}

	function renderCalendar(): void {
		updateControls();
		renderPeriodSummary();
		const firstWeekday =
			(new Date(currentYear, currentMonth, 1).getDay() + 6) % 7;
		const daysInMonth = new Date(
			currentYear,
			currentMonth + 1,
			0,
		).getDate();
		const html: string[] = [];
		const cellCount = Math.ceil((firstWeekday + daysInMonth) / 7) * 7;

		for (let index = 0; index < cellCount; index++) {
			const cellDate = new Date(
				currentYear,
				currentMonth,
				index - firstWeekday + 1,
			);
			const cellYear = cellDate.getFullYear();
			const cellMonth = cellDate.getMonth();
			const day = cellDate.getDate();
			const dateKey = `${cellYear}-${String(cellMonth + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
			const dayPosts = getPostsForDate(dateKey);
			const dayInfo = calendarDays[dateKey];
			const hasPosts = dayPosts.length > 0;
			const isSelected = selectedDateKey === dateKey;
			const isAdjacent =
				cellMonth !== currentMonth || cellYear !== currentYear;
			const isWeekend =
				cellDate.getDay() === 0 || cellDate.getDay() === 6;
			const ariaParts = [
				fullDateLabel(dateKey),
				dayInfo?.solarTerm ??
					(dayInfo
						? `农历${dayInfo.lunarMonth}${dayInfo.lunarDay}`
						: ""),
				hasPosts ? `${dayPosts.length} ${postCountLabel}` : "",
			].filter(Boolean);
			const dayAttributes = `type="button" data-date="${dateKey}" aria-pressed="${isSelected}" aria-controls="calendar-tooltip" aria-expanded="${isSelected}"${hasPosts ? ' aria-describedby="calendar-tooltip"' : " disabled"}`;
			html.push(`
				<button class="archive-calendar__day${hasPosts ? " is-clickable has-posts" : " is-disabled"}${isWeekend ? " is-weekend" : ""}${dateKey === todayKey ? " is-today" : ""}${isSelected ? " is-selected" : ""}${dayInfo?.solarTerm ? " has-solar-term" : ""}${isAdjacent ? " is-adjacent" : ""}"
					${dayAttributes} aria-label="${escapeHtml(ariaParts.join("，"))}"${dateKey === todayKey ? ' aria-current="date"' : ""}>
					<span class="archive-calendar__day-main">
						<span class="archive-calendar__day-number">${day}</span>
						<span class="archive-calendar__day-meta${dayInfo?.solarTerm ? " is-term" : ""}">${escapeHtml(dayInfo?.solarTerm ?? dayInfo?.lunarDay ?? "")}</span>
					</span>
					<span class="archive-calendar__day-side">
						${dateKey === todayKey ? `<span class="archive-calendar__today-label">${escapeHtml(todayLabel)}</span>` : ""}
						${hasPosts ? `<span class="archive-calendar__day-mark" aria-label="${dayPosts.length} 篇文章"><span class="archive-calendar__day-mark-icons" aria-hidden="true">${postIconMarkup}</span><span class="archive-calendar__day-mark-count">×${dayPosts.length}</span></span>` : ""}
					</span>
				</button>
			`);
		}
		const periodKey = `${currentYear}-${String(currentMonth).padStart(2, "0")}`;
		if (
			window.location.search ||
			dom.grid!.dataset.renderedPeriod !== periodKey ||
			dom.grid!.dataset.renderedToday !== todayKey
		) {
			dom.grid!.innerHTML = html.join("");
			dom.grid!.dataset.renderedPeriod = periodKey;
			dom.grid!.dataset.renderedToday = todayKey;
			dom.grid!.dataset.renderedVersion = calendarData.dataVersion;
		}
		if (selectedDateKey)
			renderTooltip(selectedDateKey, calendarDays[selectedDateKey]);
		else closeTooltip();
		rememberCalendarState();
		if (todayMarkerNeedsAnimation) {
			const todayCell = dom.grid!.querySelector<HTMLElement>(
				`[data-date="${todayKey}"]`,
			);
			todayCell?.classList.add("is-today-updated");
			if (todayCell)
				window.setTimeout(
					() => todayCell.classList.remove("is-today-updated"),
					700,
				);
			todayMarkerNeedsAnimation = false;
		}
	}

	todayRefreshState.refreshLoaded = () => {
		const nextDate = new Date();
		const nextTodayKey = getLocalDateKey(nextDate);
		if (nextTodayKey === todayKey) return;

		const activeElement = document.activeElement;
		let focusTarget: (() => HTMLElement | null) | undefined;
		if (
			activeElement instanceof HTMLElement &&
			widget.contains(activeElement)
		) {
			const day = activeElement.closest<HTMLElement>(
				".archive-calendar__day[data-date]",
			);
			const month = activeElement.closest<HTMLElement>(
				".archive-calendar__month-link[data-month]",
			);
			if (day?.dataset.date)
				focusTarget = () =>
					dom.grid!.querySelector<HTMLElement>(
						`[data-date="${day.dataset.date}"]`,
					);
			else if (month?.dataset.month)
				focusTarget = () =>
					dom.monthSummary!.querySelector<HTMLElement>(
						`[data-month="${month.dataset.month}"]`,
					);
			else if (activeElement.id)
				focusTarget = () => document.getElementById(activeElement.id);
		}

		today = nextDate;
		todayKey = nextTodayKey;
		todayMarkerNeedsAnimation = true;
		updateTodayDetails();
		renderCalendar();
		focusTarget?.()?.focus({ preventScroll: true });
		renderedStaticTodayKey = todayKey;
	};

	function fullDateLabel(dateKey: string): string {
		return formatDateKey(dateKey, yearSuffix);
	}

	function setMonth(year: number, month: number): void {
		let nextYear = year;
		let nextMonth = month;
		if (nextMonth < 0) {
			nextYear--;
			nextMonth = 11;
		}
		if (nextMonth > 11) {
			nextYear++;
			nextMonth = 0;
		}
		if (!isMonthInRange(nextYear, nextMonth)) return;
		currentYear = nextYear;
		currentMonth = nextMonth;
		selectedDateKey = null;
		closeTooltip();
		renderCalendar();
	}

	document.addEventListener(
		"click",
		(event) => {
			const target = event.target;
			if (!(target instanceof Element)) return;
			const link = target.closest<HTMLElement>(
				"#calendar-year-summary [data-year], #calendar-month-summary [data-month]",
			);
			if (!link) return;
			event.preventDefault();
			event.stopPropagation();
			if (link.dataset.year) {
				const year = Number(link.dataset.year);
				setMonth(year, latestMonthInYear(year));
				return;
			}
			const month = link.dataset.month;
			if (month) {
				const [year, monthNumber] = month.split("-").map(Number);
				setMonth(year, monthNumber - 1);
				applyPeriodFilter("month", month);
			}
		},
		{ capture: true, signal },
	);
	dom.previous!.addEventListener(
		"click",
		() => setMonth(currentYear, currentMonth - 1),
		{ signal },
	);
	dom.yearSelect!.addEventListener(
		"change",
		() => {
			const year = Number(dom.yearSelect!.value);
			const month = Array.from({ length: 12 }, (_, index) => index)
				.filter((index) => isMonthInRange(year, index))
				.reduce((closest, index) =>
					Math.abs(index - currentMonth) <
					Math.abs(closest - currentMonth)
						? index
						: closest,
				);
			setMonth(year, month);
		},
		{ signal },
	);
	dom.monthSelect!.addEventListener(
		"change",
		() => setMonth(currentYear, Number(dom.monthSelect!.value)),
		{ signal },
	);
	dom.next!.addEventListener(
		"click",
		() => setMonth(currentYear, currentMonth + 1),
		{ signal },
	);
	dom.latest!.addEventListener(
		"click",
		() => setMonth(today.getFullYear(), today.getMonth()),
		{ signal },
	);
	dom.yearSummary!.addEventListener("scroll", updateYearScrollState, {
		passive: true,
		signal,
	});
	window.addEventListener("resize", updateYearScrollState, { signal });
	dom.yearSummary!.addEventListener(
		"keydown",
		(event) => {
			if (event.target !== dom.yearSummary) return;
			if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
			event.preventDefault();
			scrollYearList(event.key === "ArrowRight" ? 1 : -1);
		},
		{ signal },
	);
	dom.yearScrollPrevious!.addEventListener(
		"click",
		() => scrollYearList(-1),
		{ signal },
	);
	dom.yearScrollNext!.addEventListener("click", () => scrollYearList(1), {
		signal,
	});
	dom.grid!.addEventListener(
		"click",
		(event) => {
			const target = event.target;
			if (!(target instanceof Element)) return;
			const button = target.closest<HTMLButtonElement>(
				".archive-calendar__day",
			);
			const dateKey = button?.dataset.date;
			if (!button || !dateKey) return;
			const [year, month] = dateKey.split("-").map(Number);
			selectedDateKey = dateKey;
			if (
				(year !== currentYear || month - 1 !== currentMonth) &&
				isMonthInRange(year, month - 1)
			) {
				currentYear = year;
				currentMonth = month - 1;
				renderCalendar();
				return;
			}
			dom.grid!.querySelectorAll<HTMLButtonElement>(
				".archive-calendar__day",
			).forEach((dayCell) => {
				const isActive = dayCell.dataset.date === dateKey;
				dayCell.classList.toggle("is-selected", isActive);
				dayCell.setAttribute("aria-pressed", String(isActive));
			});
			renderTooltip(dateKey, calendarDays[dateKey]);
		},
		{ signal },
	);
	dom.tooltipClose!.addEventListener("click", () => closeTooltip(true), {
		signal,
	});
	document.addEventListener(
		"pointerdown",
		(event) => {
			const target = event.target;
			if (
				selectedDateKey &&
				target instanceof Node &&
				!dom.tooltip!.contains(target)
			)
				closeTooltip();
		},
		{ capture: true, signal },
	);
	document.addEventListener(
		"click",
		(event) => {
			const target = event.target;
			if (
				selectedDateKey &&
				target instanceof Node &&
				!dom.tooltip!.contains(target)
			)
				closeTooltip();
		},
		{ capture: true, signal },
	);
	document.addEventListener(
		"focusin",
		(event) => {
			const target = event.target;
			if (
				selectedDateKey &&
				target instanceof Node &&
				!dom.tooltip!.contains(target)
			)
				closeTooltip();
		},
		{ capture: true, signal },
	);
	document.addEventListener(
		"keydown",
		(event) => {
			if (event.key === "Escape") {
				closeTooltip(true);
				return;
			}
			if (
				selectedDateKey &&
				[
					" ",
					"ArrowDown",
					"ArrowUp",
					"End",
					"Home",
					"PageDown",
					"PageUp",
				].includes(event.key) &&
				event.target instanceof Node &&
				!dom.tooltip!.contains(event.target)
			)
				closeTooltip();
		},
		{ signal },
	);
	const closeOnPageScrollIntent = (event: Event) => {
		const target = event.target;
		if (
			selectedDateKey &&
			target instanceof Node &&
			!dom.tooltip!.contains(target)
		)
			closeTooltip();
	};
	document.addEventListener("wheel", closeOnPageScrollIntent, {
		capture: true,
		passive: true,
		signal,
	});
	document.addEventListener("touchmove", closeOnPageScrollIntent, {
		capture: true,
		passive: true,
		signal,
	});
	window.addEventListener(
		"resize",
		() => selectedDateKey && placeTooltip(selectedDateKey),
		{ signal },
	);

	renderCalendar();
	if (resumeState) {
		const focusTarget = resumeState.focusDate
			? dom.grid!.querySelector<HTMLElement>(
					`[data-date="${resumeState.focusDate}"]`,
				)
			: resumeState.focusId
				? document.getElementById(resumeState.focusId)
				: null;
		pendingCalendarFocus = () =>
			focusTarget?.focus({ preventScroll: true });
		window.requestAnimationFrame(() => pendingCalendarFocus?.());
	}
	calendarResumeStates.delete(archivesPath);
	widget.dataset.calendarReady = "true";
}

onPageLifecycle("content-replace", rememberCalendarState);
onPageLifecycle("visit-end", () => {
	pendingCalendarFocus?.();
	pendingCalendarFocus = undefined;
});
onPageLifecycle("first-load", initArchiveCalendar);
onPageLifecycle("page-view", initArchiveCalendar);
