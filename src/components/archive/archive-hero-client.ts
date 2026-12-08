import { navigateToPage } from "@/utils/navigation-utils";
import { onPageLifecycle } from "@/utils/page-lifecycle";

type ArchiveFilterKey =
	| "category"
	| "tag"
	| "uncategorized"
	| "year"
	| "month"
	| "date"
	| "q";

interface ArchiveHeroConfig {
	archiveUrl: string;
	filterOptions: {
		categories: Array<{ slug: string; name: string }>;
		tags: Array<{ slug: string; name: string }>;
	};
}

const FILTERS: Array<{ key: ArchiveFilterKey; label: string }> = [
	{ key: "category", label: "分类" },
	{ key: "tag", label: "标签" },
	{ key: "uncategorized", label: "分类" },
	{ key: "year", label: "年份" },
	{ key: "month", label: "月份" },
	{ key: "date", label: "日期" },
	{ key: "q", label: "关键词" },
];

let activeController: AbortController | undefined;

function readConfig(): ArchiveHeroConfig | null {
	const script = document.getElementById("archive-hero-data");
	if (!script?.textContent) return null;

	try {
		return JSON.parse(script.textContent) as ArchiveHeroConfig;
	} catch (error) {
		console.error("Failed to read archive filter labels:", error);
		return null;
	}
}

function getFilterValue(
	key: ArchiveFilterKey,
	value: string,
	config: ArchiveHeroConfig,
): string {
	if (key === "uncategorized") return "未分类";
	if (key === "category") {
		return (
			config.filterOptions.categories.find((item) => item.slug === value)
				?.name ?? value
		);
	}
	if (key === "tag") {
		return (
			config.filterOptions.tags.find((item) => item.slug === value)
				?.name ?? value
		);
	}
	if (key === "year") return `${value}年`;
	if (key === "month" && /^\d{4}-\d{2}$/.test(value)) {
		const [year, month] = value.split("-");
		return `${year}年${Number(month)}月`;
	}
	if (key === "date" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
		const [year, month, day] = value.split("-");
		return `${year}年${Number(month)}月${Number(day)}日`;
	}
	return value;
}

function getCurrentFilters(config: ArchiveHeroConfig): Array<{
	key: ArchiveFilterKey;
	label: string;
	value: string;
}> {
	const params = new URLSearchParams(window.location.search);
	const filters: Array<{
		key: ArchiveFilterKey;
		label: string;
		value: string;
	}> = [];
	for (const { key, label } of FILTERS) {
		if (key === "uncategorized") {
			if (params.has(key)) filters.push({ key, label, value: "未分类" });
			continue;
		}
		const value = params.get(key);
		if (value)
			filters.push({
				key,
				label,
				value: getFilterValue(key, value, config),
			});
	}
	return filters;
}

export function initArchiveHeroFilters(): void {
	activeController?.abort();
	const config = readConfig();
	const chips = document.getElementById("archive-hero-filter-chips");
	const searchForm = document.getElementById(
		"archive-hero-search-form",
	) as HTMLFormElement | null;
	const searchInput = document.getElementById(
		"archive-hero-search-input",
	) as HTMLInputElement | null;
	const clearButton = document.getElementById("archive-hero-clear");
	const status = document.getElementById("archive-hero-filter-status");
	if (
		!config ||
		!chips ||
		!searchForm ||
		!searchInput ||
		!clearButton ||
		!status
	)
		return;
	const currentConfig = config;
	const chipContainer = chips;
	const filterSearchForm = searchForm;
	const filterSearchInput = searchInput;
	const filterClearButton = clearButton;
	const filterStatus = status;

	const controller = new AbortController();
	activeController = controller;
	const { signal } = controller;

	function render(): void {
		const filters = getCurrentFilters(currentConfig);
		filterSearchInput.value =
			new URLSearchParams(window.location.search).get("q") ?? "";
		chipContainer
			.querySelectorAll(".archive-hero__filter-chip")
			.forEach((chip) => chip.remove());
		filterClearButton.hidden = filters.length === 0;
		filterStatus.hidden = filters.length === 0;
		filterStatus.textContent = filters.length
			? `已应用 ${filters.length} 个筛选条件`
			: "";

		for (const filter of filters) {
			const chip = document.createElement("button");
			chip.type = "button";
			chip.className = "archive-hero__filter-chip";
			chip.dataset.filterKey = filter.key;
			chip.setAttribute(
				"aria-label",
				`移除${filter.label}筛选：${filter.value}`,
			);
			chip.append(
				document.createTextNode(`${filter.label}：${filter.value}`),
			);

			const removeIcon = document.createElement("span");
			removeIcon.className = "archive-hero__filter-chip-remove";
			removeIcon.setAttribute("aria-hidden", "true");
			removeIcon.textContent = "×";
			chip.append(removeIcon);
			chipContainer.append(chip);
		}
	}

	filterSearchForm.addEventListener(
		"submit",
		(event) => {
			event.preventDefault();
			const nextUrl = new URL(window.location.href);
			const query = filterSearchInput.value.trim();
			if (query) nextUrl.searchParams.set("q", query);
			else nextUrl.searchParams.delete("q");
			navigateToPage(
				`${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}`,
			);
		},
		{ signal },
	);

	chipContainer.addEventListener(
		"click",
		(event) => {
			const target = event.target;
			if (!(target instanceof Element)) return;
			const chip = target.closest<HTMLButtonElement>("[data-filter-key]");
			const key = chip?.dataset.filterKey as ArchiveFilterKey | undefined;
			if (!key) return;

			const nextUrl = new URL(window.location.href);
			nextUrl.searchParams.delete(key);
			navigateToPage(
				`${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}`,
			);
		},
		{ signal },
	);
	document.addEventListener(
		"click",
		(event) => {
			const target = event.target;
			if (!(target instanceof Element)) return;
			const link = target.closest<HTMLAnchorElement>("a[href]");
			if (!link) return;

			const destination = new URL(link.href, window.location.href);
			if (destination.pathname !== window.location.pathname) return;
			const key = (["category", "tag"] as const).find((filterKey) =>
				destination.searchParams.has(filterKey),
			);
			if (!key) return;

			event.preventDefault();
			event.stopPropagation();
			const nextUrl = new URL(window.location.href);
			for (const filterKey of [
				"category",
				"tag",
				"uncategorized",
				"year",
				"month",
				"date",
				"q",
			]) {
				if (!destination.searchParams.has(filterKey)) continue;
				nextUrl.searchParams.set(
					filterKey,
					destination.searchParams.get(filterKey) ?? "",
				);
			}
			navigateToPage(
				`${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}`,
			);
		},
		{ capture: true, signal },
	);
	filterClearButton.addEventListener(
		"click",
		() => navigateToPage(currentConfig.archiveUrl),
		{ signal },
	);

	// Swup 会替换 Hero 节点，重新读取当前地址以同步筛选条件。
	render();
}

onPageLifecycle("first-load", initArchiveHeroFilters);
onPageLifecycle("page-view", initArchiveHeroFilters);
