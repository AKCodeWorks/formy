import type {
	RemoteForm,
	RemoteFormEnhanceInstance,
	RemoteFormInput,
	RemoteFormIssue,
	RemoteQueryUpdate
} from '$app/server';
import { tick } from 'svelte';

type NativeForm<Input extends RemoteFormInput | void, Result> = Omit<
	RemoteForm<Input, Result>,
	'for'
>;
type MaybePromise<T> = T | PromiseLike<T>;
type OutcomeHook = 'onSuccess' | 'onFail' | 'onFinally';

const activeSubmissions = new WeakSet<object>();

type Success<Result> = { status: 'success'; result: Result | undefined };
type Failure = {
	status: 'fail';
	issues: RemoteFormIssue[] | undefined;
};
type SubmissionError = { status: 'error'; error: unknown };

export type FormyOutcome<Result> =
	Success<Result> | Failure | SubmissionError | { status: 'cancelled' };

type Context<Input extends RemoteFormInput | void, Result> = {
	form: RemoteFormEnhanceInstance<Input, Result>;
};

export type FormyOptions<
	Input extends RemoteFormInput | void,
	Result,
	Form extends NativeForm<Input, Result> = RemoteForm<Input, Result>
> = {
	form: NativeForm<Input, Result> & Form;
	/** Return false to cancel the submission. */
	onSubmit?: (context: Context<Input, Result>) => MaybePromise<boolean | void>;
	onSuccess?: (context: Context<Input, Result> & Success<Result>) => MaybePromise<void>;
	onFail?: (context: Context<Input, Result> & Failure) => MaybePromise<void>;
	onError?: (context: Context<Input, Result> & SubmissionError) => MaybePromise<void>;
	/** Handle an outcome hook that throws after the submission outcome is known. */
	onHookError?: (
		context: Context<Input, Result> & {
			hook: OutcomeHook;
			error: unknown;
			outcome: FormyOutcome<Result>;
		}
	) => MaybePromise<void>;
	onFinally?: (context: Context<Input, Result> & FormyOutcome<Result>) => MaybePromise<void>;
	/** Select remote queries to refresh with the submission. */
	updates?: (context: Context<Input, Result>) => readonly RemoteQueryUpdate[];
	/** Reset the form after success. Defaults to true, matching SvelteKit. */
	resetOnSuccess?: boolean;
};

export class Formy<
	Input extends RemoteFormInput | void,
	Result,
	Form extends NativeForm<Input, Result> = RemoteForm<Input, Result>
> {
	declare readonly action: string;
	declare readonly method: 'POST';
	readonly [attachment: symbol]: (node: HTMLFormElement) => void;
	readonly #form: NativeForm<Input, Result> & Form;

	readonly #submit: NativeForm<Input, Result>['submit'] = () => {
		if (activeSubmissions.has(this.#form)) {
			const cancelled = Promise.resolve(false);
			return Object.assign(cancelled, { updates: () => cancelled });
		}

		activeSubmissions.add(this.#form);
		const release = () => {
			activeSubmissions.delete(this.#form);
		};

		try {
			const submission = this.#form.submit();
			void submission.then(release, release);
			return submission;
		} catch (error) {
			release();
			throw error;
		}
	};

	constructor(options: FormyOptions<Input, Result, Form>) {
		this.#form = options.form;

		const attributes = options.form.enhance(async (form) => {
			const context = { form };
			let outcome: FormyOutcome<Result> = { status: 'cancelled' };
			const ownsSubmission = !activeSubmissions.has(this.#form);
			if (ownsSubmission) activeSubmissions.add(this.#form);

			const runOutcomeHook = async (hook: OutcomeHook, callback: () => MaybePromise<void>) => {
				try {
					await callback();
				} catch (error) {
					if (!options.onHookError) throw error;
					await options.onHookError({ ...context, hook, error, outcome });
				}
			};

			try {
				if (!ownsSubmission) return;

				try {
					if ((await options.onSubmit?.(context)) === false) return;

					const updates = options.updates?.(context);
					const submission = form.submit();
					const succeeded = await (updates === undefined
						? submission
						: submission.updates(...updates));

					outcome = succeeded
						? { status: 'success', result: form.result }
						: { status: 'fail', issues: form.fields.allIssues() };
				} catch (error) {
					outcome = { status: 'error', error };
					if (!options.onError) throw error;
					await options.onError({ ...context, ...outcome });
					return;
				}

				if (outcome.status === 'success') {
					const success = { ...context, ...outcome };
					await runOutcomeHook('onSuccess', () => options.onSuccess?.(success));
					if (options.resetOnSuccess !== false) {
						await tick();
						if (form.element.isConnected) HTMLFormElement.prototype.reset.call(form.element);
					}
				} else {
					const failure = { ...context, ...outcome };
					await runOutcomeHook('onFail', () => options.onFail?.(failure));
				}
			} finally {
				try {
					await runOutcomeHook('onFinally', () => options.onFinally?.({ ...context, ...outcome }));
				} finally {
					if (ownsSubmission) activeSubmissions.delete(this.#form);
				}
			}
		});

		// SvelteKit's enumerable symbol attaches the enhanced submit handler.
		// Keep the descriptors so the action remains live as the URL changes.
		for (const key of Reflect.ownKeys(attributes)) {
			const descriptor = Object.getOwnPropertyDescriptor(attributes, key);
			if (descriptor?.enumerable) Object.defineProperty(this, key, descriptor);
		}
	}

	get form() {
		return this.#form;
	}

	get fields(): NativeForm<Input, Result>['fields'] {
		return this.#form.fields;
	}

	get errors() {
		return this.fields.allIssues();
	}

	get firstIssue() {
		return this.errors?.[0];
	}

	get dirty(): boolean {
		// SvelteKit's field proxy supports dirty() at the root, while its inputless form type omits it.
		const fields = this.fields as typeof this.fields & { dirty?: () => boolean };
		return fields.dirty?.() ?? false;
	}

	get result() {
		return this.#form.result;
	}

	get pending() {
		return this.#form.pending;
	}

	get submitted() {
		return this.#form.submitted;
	}

	get element() {
		return this.#form.element;
	}

	get validate() {
		return this.#form.validate;
	}

	get submit() {
		return this.#submit;
	}

	enhance(callback: Parameters<NativeForm<Input, Result>['enhance']>[0]) {
		return this.#form.enhance(callback);
	}

	get for(): Form extends { for: infer For } ? For : undefined {
		const native: NativeForm<Input, Result> & Partial<Pick<RemoteForm<Input, Result>, 'for'>> =
			this.#form;
		return native.for?.bind(native) as Form extends { for: infer For } ? For : undefined;
	}

	submitEnhanced(submitter?: HTMLElement): void {
		const element = this.element;
		if (!element) throw new Error('Formy must be attached to a form before submitting');
		HTMLFormElement.prototype.requestSubmit.call(element, submitter);
	}

	preflight(schema: Parameters<NativeForm<Input, Result>['preflight']>[0]): this {
		this.#form.preflight(schema);
		return this;
	}
}
