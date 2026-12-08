import { getBannerImages, type BannerImages } from "@/services/banner";
import type { SiteConfig } from "@/types/config";
import { getFooterViewModel, type FooterViewModel } from "@/services/footer";
import { getCategoryHubUrl, getPostListUrl } from "@/utils/url";
import { resolvePageLayout } from "./resolver";
import type {
	PageInteractionPolicy,
	PageLayoutPolicyName,
	ResolvedPageLayout,
} from "./types";

export type MainGridLayoutViewModel = {
	bannerImages: BannerImages;
	pageLayout: ResolvedPageLayout;
	interaction: PageInteractionPolicy;
	footer: FooterViewModel;
	banner: {
		hasCredit: boolean;
		hasCreditLink: boolean;
		isHomePage: boolean;
		showHomeText: boolean | undefined;
		mobileNonHomeClass: string;
		credit: SiteConfig["banner"]["credit"];
	};
	mainPanel: {
		mobileNonHomeClass: string;
		noBannerLayoutClass: string;
		transparentClass: string;
	};
};

export type BuildMainGridLayoutViewModelOptions = {
	config: SiteConfig;
	layoutPolicy: PageLayoutPolicyName;
	pathname: string;
};

export async function buildMainGridLayoutViewModel({
	config,
	layoutPolicy,
	pathname,
}: BuildMainGridLayoutViewModelOptions): Promise<MainGridLayoutViewModel> {
	const isHomePage = pathname === "/" || pathname === "";
	const usesContentStart =
		pathname.startsWith(getCategoryHubUrl()) ||
		pathname.startsWith(getPostListUrl());
	const keepsBannerOnContentPage =
		layoutPolicy === "listing" || layoutPolicy === "post";
	const mobileNonHomeClass =
		!isHomePage && !keepsBannerOnContentPage ? "mobile-hide-banner" : "";
	const transparentClass =
		config.wallpaperMode.defaultMode === "full-banner"
			? "wallpaper-transparent"
			: "";
	const [bannerImages, footer] = await Promise.all([
		getBannerImages(config),
		getFooterViewModel(),
	]);

	return {
		bannerImages,
		footer,
		pageLayout: resolvePageLayout(layoutPolicy),
		interaction: {
			navbar: isHomePage ? "banner-aware" : "fixed-visible",
			entryScroll: usesContentStart ? "content-start" : "top",
		},
		banner: {
			hasCredit: config.banner.credit.enable,
			hasCreditLink: !!config.banner.credit.url,
			isHomePage,
			showHomeText: config.banner.homeText?.enable && isHomePage,
			mobileNonHomeClass,
			credit: config.banner.credit,
		},
		mainPanel: {
			mobileNonHomeClass: mobileNonHomeClass
				? "mobile-main-no-banner"
				: "",
			noBannerLayoutClass:
				config.wallpaperMode.defaultMode === "none"
					? "no-banner-layout"
					: "",
			transparentClass,
		},
	};
}
