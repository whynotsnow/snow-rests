import { getPostSearchIndex } from "@/services/post-list";

export const prerender: boolean = true;

export async function GET(): Promise<Response> {
	return Response.json(await getPostSearchIndex(), {
		headers: { "Cache-Control": "public, max-age=0, must-revalidate" },
	});
}
