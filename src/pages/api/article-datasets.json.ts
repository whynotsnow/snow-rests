import { buildArticleDatasetManifest } from "@/services/article-dataset-manifest";
import { getContentStore } from "@/services/core/content-store";

export const prerender = true;

export async function GET(): Promise<Response> {
	const store = await getContentStore();
	const manifest = buildArticleDatasetManifest(store.posts);

	return Response.json(manifest, {
		headers: {
			"Cache-Control": "public, max-age=0, must-revalidate",
			"Access-Control-Allow-Origin": "*",
			"Content-Type": "application/json; charset=utf-8",
		},
	});
}
