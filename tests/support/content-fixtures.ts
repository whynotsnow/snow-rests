export const E2E_CATEGORY = {
	name: "测试内容",
	slug: "test-content",
	path: "/categories/test-content/",
	tagApiPath: "/api/categories/test-content.json/",
	markdownTagPath: "/categories/test-content/?tag=markdown",
	missingTagPath: "/categories/test-content/?tag=missing-tag",
	tagLinkPrefix: "/categories/test-content/?tag=",
	tagApiGlob: "**/api/categories/test-content.json/",
	pathPattern: /\/categories\/test-content\/$/,
} as const;

export const E2E_POSTS = {
	writing: {
		title: "测试文章写作与 Frontmatter",
		path: "/posts/fixture-markdown-writing/",
		pathPattern: /\/posts\/fixture-markdown-writing\/$/,
	},
	extended: {
		path: "/posts/fixture-markdown-extended/",
		pathPattern: /\/posts\/fixture-markdown-extended\/$/,
	},
	tocGuide: {
		path: "/posts/fixture-toc-guide/",
	},
	encrypted: {
		path: "/posts/fixture-encrypted-example/",
		legacyPath: "/posts/fixture-encrypted-source/",
		canonicalUrl:
			"https://blog.whynotsnow.com/posts/fixture-encrypted-example/",
	},
} as const;
