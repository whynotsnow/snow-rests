import { describe, expect, it } from "vitest";
import type { CalendarPostData } from "@/services/calendar";
import {
	buildArchiveCalendarData,
	buildArchiveCalendarInitialSnapshot,
	buildArchiveCalendarInitialView,
} from "@/services/archive-calendar";

function post(date: string): CalendarPostData {
	return {
		id: date,
		title: `Post ${date}`,
		description: "Summary",
		date,
		url: `/posts/${date}/`,
		tags: [],
		words: 120,
		minutes: 1,
	};
}

describe("archive calendar bounds", () => {
	it("builds a compact initial snapshot for the static month view", () => {
		const calendar = buildArchiveCalendarData([post("2026-08-10")]);
		const now = new Date(2026, 7, 15);
		const initialView = buildArchiveCalendarInitialView(
			calendar,
			new URLSearchParams(),
			now,
		);
		const snapshot = buildArchiveCalendarInitialSnapshot(
			calendar,
			initialView,
		);

		expect(calendar.schemaVersion).toBe(1);
		expect(snapshot).toEqual({
			schemaVersion: 1,
			dataVersion: calendar.dataVersion,
			initialView: {
				year: initialView.year,
				month: initialView.month,
				todayKey: initialView.todayKey,
			},
		});
		expect(initialView.cells).toHaveLength(42);
		expect("postDateMap" in snapshot).toBe(false);
		expect("calendarDays" in snapshot).toBe(false);
		expect(snapshot.initialView).toEqual({
			year: 2026,
			month: 7,
			todayKey: "2026-08-15",
		});
	});

	it("includes adjacent-month date metadata for the grid", () => {
		const calendar = buildArchiveCalendarData([post("2026-08-10")]);

		expect(calendar.calendarDays["2025-12-31"]).toBeDefined();
		expect(calendar.calendarDays["2027-01-01"]).toBeDefined();
	});

	it("uses the actual earliest and latest post months", () => {
		const calendar = buildArchiveCalendarData([
			post("2023-02-10"),
			post("2026-08-10"),
		]);

		expect(calendar.stats.minYear).toBe(2023);
		expect(calendar.stats.maxYear).toBe(2026);
		expect(calendar.stats.earliestMonth).toBe(1);
		expect(calendar.stats.latestMonth).toBe(7);
		expect(
			calendar.yearSummaries.map(({ year, postCount }) => [
				year,
				postCount,
			]),
		).toEqual([
			[2026, 1],
			[2023, 1],
		]);
		expect(calendar.yearSummaries[0]?.months).toHaveLength(1);
		expect(calendar.yearSummaries[0]?.months[0]).toEqual({
			month: 7,
			postCount: 1,
		});
	});

	it("uses the current month as the empty archive fallback", () => {
		const calendar = buildArchiveCalendarData([]);
		const now = new Date();

		expect(calendar.stats.minYear).toBe(now.getFullYear());
		expect(calendar.stats.maxYear).toBe(now.getFullYear());
		expect(calendar.stats.earliestMonth).toBe(now.getMonth());
		expect(calendar.stats.latestMonth).toBe(now.getMonth());
	});
});
