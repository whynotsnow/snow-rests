type UmamiConfig = {
	readonly enabled: boolean;
	readonly shareUrl: string;
	readonly scripts: string;
};

export const umamiConfig: UmamiConfig = {
	enabled: true, // 是否显示Umami统计
	shareUrl:
		import.meta.env.UMAMI_SHARE_URL ||
		"https://cloud.umami.is/analytics/us/share/1p6c4kWjMRHn3C3J",
	scripts: `
<script defer src="https://cloud.umami.is/script.js" data-website-id="7c6f4640-13c0-426d-a138-4f9d2c857ec4"></script>
  `.trim(), // 上面填你要插入的Script,不用再去Layout中插入
};

export const GTM_ID: string = import.meta.env.GTM_ID || "GTM-KRX3XGVH";
export const CLARITY_PROJECT_ID: string =
	import.meta.env.CLARITY_PROJECT_ID || "tjr3vkhj8i";
