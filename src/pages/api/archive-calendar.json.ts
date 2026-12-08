import { buildArchiveCalendarData } from "@/services/archive-calendar";
import { getCalendarData } from "@/services/calendar";

export const prerender = true;

export async function GET(): Promise<Response> {
	const calendar = buildArchiveCalendarData(await getCalendarData());

	return Response.json(calendar, {
		headers: {
			"Cache-Control": "public, max-age=0, must-revalidate",
			"Content-Type": "application/json; charset=utf-8",
		},
	});
}
