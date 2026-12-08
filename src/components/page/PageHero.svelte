<script lang="ts">
	import "./listing-hero.css";

	export let title: string;
	export let description: string | undefined = undefined;
	export let headingId = "page-hero-title";
	export let headingClass = "";
	let className = "";
	export { className as class };
</script>

<section
	class={`listing-hero ds-surface-card ds-stack ${className}`}
	aria-labelledby={headingId}
	data-page-hero
>
	{#if $$slots.toolbar}
		<div class="listing-hero__toolbar ds-cluster">
			<slot name="toolbar" />
		</div>
	{/if}
	<div class="listing-hero__heading">
		<div>
			<h1 id={headingId} class={`listing-hero__title ${headingClass}`}>
				{title}
			</h1>
			{#if description}
				<p class="listing-hero__description">{description}</p>
			{/if}
		</div>
		{#if $$slots.trailing}
			<div class="listing-hero__action"><slot name="trailing" /></div>
		{/if}
	</div>
	<slot />
</section>
