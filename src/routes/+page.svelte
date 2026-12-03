<script lang="ts">
	import { asset } from '$app/paths';
	import { page } from '$app/state';
	import Guide from './docs/guide.svx';
	import './docs/site.css';

	const sections = [
		{ id: 'installation', label: 'Installation' },
		{ id: 'quick-start', label: 'Quick start' },
		{ id: 'lifecycle-hooks', label: 'Lifecycle hooks' },
		{ id: 'the-form-api', label: 'The form API' },
		{ id: 'keyed-forms', label: 'Keyed forms' },
		{ id: 'playground', label: 'Playground' }
	];
	const current = $derived(page.url.hash.slice(1) || 'installation');
</script>

<svelte:head>
	<title>Formy documentation</title>
	<meta
		name="description"
		content="Formy adds submission hooks to SvelteKit remote forms. See how to install it, use the API, and submit a remote form."
	/>
	<meta name="theme-color" content="#1d1128" />
</svelte:head>

{#snippet sectionLinks(mobile: boolean)}
	{#each sections as section (section.id)}
		<a
			href={'#' + section.id}
			aria-current={current === section.id ? 'location' : undefined}
			onclick={(event) => {
				if (mobile) event.currentTarget.closest('details')?.removeAttribute('open');
			}}
		>
			{section.label}
		</a>
	{/each}
{/snippet}

<a class="skip-link" href="#main">Skip to content</a>
<header class="site-header">
	<div class="header-content">
		<a class="wordmark" href="#main">formy</a>
		<nav class="header-links" aria-label="Project links">
			<a href="https://github.com/akcodeworks/formy">GitHub</a>
			<a href="https://svelte.dev/docs/kit/remote-functions">SvelteKit remote forms</a>
		</nav>
	</div>
</header>

<div class="docs-layout">
	<nav class="sidebar" aria-label="On this page">
		<p>On this page</p>
		{@render sectionLinks(false)}
	</nav>

	<details class="mobile-nav">
		<summary>On this page</summary>
		<nav aria-label="On this page">
			{@render sectionLinks(true)}
		</nav>
	</details>

	<main id="main">
		<header class="page-heading">
			<h1>Formy</h1>
			<p>
				Superforms-style hooks for SvelteKit remote forms. Use Formy anywhere you'd use a remote
				form. Spread it onto <code>&lt;form&gt;</code> and keep using SvelteKit's typed fields.
			</p>
		</header>

		<article class="guide" aria-label="Formy guide">
			<Guide />
		</article>
	</main>
</div>

<footer class="site-footer">
	<div class="footer-content">
		<div class="company">
			<img src={asset('ak-codeworks.png')} width="80" height="80" alt="" />
			<span>AK CodeWorks</span>
		</div>
		<a href="#main">Back to top</a>
	</div>
</footer>
