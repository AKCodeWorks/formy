<script lang="ts">
	import { Formy } from '#lib';
	import { greet } from './playground.remote';

	let message = $state('');
	let outcome = $state<'success' | 'fail' | 'error' | 'cancelled'>();

	const form = new Formy({
		form: greet,
		resetOnSuccess: false,
		onSubmit: () => {
			message = '';
			outcome = undefined;
		},
		onSuccess: ({ result }) => {
			message = result?.message ?? 'Submitted.';
		},
		onFail: ({ issues }) => {
			message = issues?.[0]?.message ?? 'Check your input.';
		},
		onError: () => {
			message = 'The form could not be submitted.';
		},
		onFinally: ({ status }) => {
			outcome = status;
		}
	});
</script>

<div class="playground">
	<form {...form}>
		<label for="demo-name">Name</label>
		<div class="playground-input">
			<input
				id="demo-name"
				{...form.fields.name.as('text')}
				placeholder="Ada Lovelace"
				aria-describedby="demo-status"
			/>
			<button type="submit" class="submit-button" disabled={form.pending > 0}>
				{form.pending > 0 ? 'Submitting…' : 'Say hello'}
			</button>
		</div>
		<p
			class={['playground-status', { invalid: outcome === 'fail' || outcome === 'error' }]}
			id="demo-status"
			role="status"
		>
			{message ||
				form.firstIssue?.message ||
				form.result?.message ||
				'Submit a name to see the remote result.'}
		</p>
	</form>
	<dl class="playground-state">
		<div>
			<dt>dirty</dt>
			<dd>{String(form.dirty)}</dd>
		</div>
		<div>
			<dt>onFinally.status</dt>
			<dd>{outcome ?? 'idle'}</dd>
		</div>
	</dl>
</div>
