<script lang="ts">
	const command = 'npm install @akcodeworks/formy';
	let copyState = $state<'ready' | 'copied' | 'failed'>('ready');

	async function copy() {
		try {
			await navigator.clipboard.writeText(command);
			copyState = 'copied';
		} catch {
			copyState = 'failed';
		}
	}
</script>

<div class="command">
	<div class="command-text"><span aria-hidden="true">$</span><code>{command}</code></div>
	<button class="copy-button" type="button" onclick={copy} aria-label="Copy install command">
		{copyState === 'copied' ? 'Copied' : 'Copy'}
	</button>
</div>
<p class={{ 'sr-only': copyState !== 'failed' }} role="status">
	{copyState === 'copied'
		? 'Install command copied.'
		: copyState === 'failed'
			? 'Select the command to copy it.'
			: ''}
</p>
