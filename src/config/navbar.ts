import {
	LinkPreset,
	type NavBarConfig,
	type NavBarLink,
} from "../types/config";
import { siteConfig } from "./site";
import { commentConfig } from "./comments";

type FeaturePageKey = Exclude<keyof typeof siteConfig.featurePages, "albums">;
type NavBarItem = NavBarLink | LinkPreset;

type AutoNavBarConfig = {
	baseLinks: NavBarItem[];
	featureOrder: FeaturePageKey[];
	featureItems: Record<FeaturePageKey, NavBarItem>;
	extraLinks?: NavBarItem[];
};

const featurePageNavItems: Record<FeaturePageKey, NavBarItem> = {
	anime: LinkPreset.Anime,
	diary: LinkPreset.Diary,
	friends: LinkPreset.Friends,
	projects: LinkPreset.Projects,
	skills: LinkPreset.Skills,
	timeline: LinkPreset.Timeline,
	devices: LinkPreset.Devices,
};

const navBarAutoConfig: AutoNavBarConfig = {
	baseLinks: [LinkPreset.Home, LinkPreset.Posts, LinkPreset.Archive],
	featureOrder: [
		"diary",
		"friends",
		"timeline",
		"anime",
		"projects",
		"skills",
		"devices",
	],
	featureItems: featurePageNavItems,
	extraLinks: [
		...(commentConfig.enable && commentConfig.twikoo
			? [LinkPreset.Guestbook]
			: []),
		{
			name: "About",
			url: "/about/",
			icon: "material-symbols:info",
		},
	],
};

const createNavBarConfig = (config: AutoNavBarConfig): NavBarConfig => {
	const featureLinks = config.featureOrder
		.filter((featureKey) => siteConfig.featurePages[featureKey])
		.map((featureKey) => config.featureItems[featureKey]);

	return {
		links: [
			...config.baseLinks,
			...featureLinks,
			...(config.extraLinks ?? []),
		],
	};
};

export const navBarConfig: NavBarConfig = createNavBarConfig(navBarAutoConfig);
