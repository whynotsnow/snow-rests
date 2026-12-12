import type { GetStaticPaths } from "astro";
import dayjs from "dayjs";
import utc from "dayjs/plugin/utc";
import {
	getFileDirFromPath,
	resolveSharePosterImages,
} from "../core/content-assets";
import { formatDateToYYYYMMDD } from "@/utils/date-utils";
import { siteConfig, profileConfig } from "@/config";
import type { BlogPostingJsonLd, PostDetailPageProps } from "./types";
import { getContentStore } from "../core/content-store";
import { getRawPostById } from "../core/source";
import { getRenderedPost } from "../core/post-renderer";
import { runPostBuildTask } from "../core/concurrency";
import { buildPostDetailStaticPathItems } from "./static-paths";
import {
	buildDeterministicRandomPostLinks,
	buildGlobalDiscoveryCards,
	buildRecommendedPostLinks,
	toSupportPostLink,
} from "../support";
import { buildTwikooCommentPath } from "./comment-path";
import {
	loadBuildDatasetSnapshots,
	readUmamiStats,
	type BuildDatasetSnapshots,
} from "../build-datasets";

dayjs.extend(utc);

export type PostDetailStaticPathProps = {
	postId: string;
	articleKey: string;
	buildDatasets?: BuildDatasetSnapshots;
};

export async function getPostDetailPageData(
	postId: string,
	buildDatasets?: BuildDatasetSnapshots,
	articleKey?: string,
): Promise<PostDetailPageProps> {
	const [store, raw] = await Promise.all([
		getContentStore(),
		getRawPostById(postId),
	]);
	const index = store.postsById.get(postId);
	if (!index) throw new Error(`Missing post index for ${postId}`);
	const datasetKey = articleKey ?? index.route.canonicalUrl;

	// 文章正文渲染和分享图资源解析并行，但都保持在详情页服务边界内。
	const [{ Content, headings }, { posterCoverUrl, posterAvatarUrl }] =
		await Promise.all([
			getRenderedPost(raw),
			runPostBuildTask(() => resolveSharePosterImages(raw)),
		]);

	const lastModified = dayjs(raw.data.updated || raw.data.published)
		.utc()
		.format("YYYY-MM-DDTHH:mm:ss");
	const canonicalUrl = new URL(
		index.route.canonicalUrl,
		siteConfig.siteURL,
	).toString();

	const jsonLd: BlogPostingJsonLd = {
		"@context": "https://schema.org",
		"@type": "BlogPosting",
		headline: index.title,
		description: index.description || index.title,
		keywords: raw.data.tags,
		author: {
			"@type": "Person",
			name: profileConfig.name,
		},
		datePublished: formatDateToYYYYMMDD(index.published),
		url: canonicalUrl,
		mainEntityOfPage: {
			"@type": "WebPage",
			"@id": canonicalUrl,
		},
		inLanguage: raw.data.lang
			? raw.data.lang.replace("_", "-")
			: siteConfig.lang.replace("_", "-"),
	};
	const continueReading = [index.prev, index.next]
		.map((link) =>
			link
				? store.posts.find(
						(post) => post.route.canonicalUrl === link.url,
					)
				: undefined,
		)
		.filter((post): post is NonNullable<typeof post> => Boolean(post))
		.map(toSupportPostLink);
	// 推荐和随机列表都排除前后篇，避免详情页 support 区重复同一篇文章。
	const recommendedPosts = buildRecommendedPostLinks({
		current: index,
		posts: store.posts,
		limit: 4,
	}).filter(
		(post) =>
			!continueReading.some((continued) => continued.id === post.id),
	);
	const visibleRecommendedPosts = recommendedPosts.slice(0, 3);
	const randomPosts = buildDeterministicRandomPostLinks({
		seed: index.id,
		posts: store.posts,
		excludeIds: [
			index.id,
			...continueReading.map((post) => post.id),
			...visibleRecommendedPosts.map((post) => post.id),
		],
		limit: 3,
	});

	return {
		id: index.id,
		title: index.title,
		description: index.description,
		author: raw.data.author,
		lang: raw.data.lang,
		banner: raw.data.image || undefined,
		header: {
			id: index.id,
			title: index.title,
			published: index.published,
			updated: index.updated,
			category: index.category,
			tags: index.tags,
			words: index.words,
			minutes: index.minutes,
			hasCover: Boolean(raw.data.image),
			canonicalPath: new URL(index.route.canonicalUrl, siteConfig.siteURL)
				.pathname,
			buildDatasetMode: buildDatasets?.enabled ?? false,
			pageStats: readUmamiStats(
				buildDatasets?.articles[datasetKey] ?? {},
			),
		},
		cover: raw.data.image
			? {
					src: index.cover ?? raw.data.image,
					basePath: index.cover
						? undefined
						: getFileDirFromPath(raw.filePath ?? ""),
				}
			: undefined,
		encryption: {
			enabled: Boolean(raw.data.encrypted && raw.data.password),
			password: raw.data.password,
		},
		comment: {
			enabled: raw.data.comment,
			path: buildTwikooCommentPath(index.route.canonicalUrl),
		},
		license: {
			sourceLink: raw.data.sourceLink,
			licenseName: raw.data.licenseName,
			licenseUrl: raw.data.licenseUrl,
		},
		navigation: { prev: index.prev, next: index.next },
		support: {
			continueReading,
			recommendedPosts: visibleRecommendedPosts,
			randomPosts,
			discoveryCards: buildGlobalDiscoveryCards({
				posts: store.posts,
				categories: store.categories,
			}),
		},
		canonicalUrl,
		canonicalOgSlug: index.route.canonicalSlug,
		Content,
		headings,
		lastModified,
		jsonLd,
		posterCoverUrl,
		posterAvatarUrl,
		...(buildDatasets
			? {
					buildDatasets: {
						article: buildDatasets.articles[datasetKey] ?? {},
						site: buildDatasets.site,
						provenance: buildDatasets.provenance.filter((item) =>
							[
								...Object.values(
									buildDatasets.articles[datasetKey] ?? {},
								)
									.flat()
									.map((entry) => entry.datasetId),
								...Object.values(buildDatasets.site).map(
									(entry) => entry.datasetId,
								),
							].includes(item.datasetId),
						),
					},
				}
			: {}),
	};
}

export const buildPostDetailStaticPaths: GetStaticPaths = async () => {
	const { posts } = await getContentStore();
	const paths = buildPostDetailStaticPathItems(posts);
	const buildDatasets = await loadBuildDatasetSnapshots(
		paths.map((path) => path.props.articleKey),
	);
	return paths.map((path) => ({
		...path,
		props: {
			...path.props,
			buildDatasets: {
				enabled: buildDatasets.enabled,
				articles: {
					[path.props.articleKey]:
						buildDatasets.articles[path.props.articleKey] ?? {},
				},
				site: buildDatasets.site,
				provenance: buildDatasets.provenance,
			},
		},
	}));
};
