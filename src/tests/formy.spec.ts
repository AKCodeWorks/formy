import type { RemoteForm, RemoteFormEnhanceCallback, RemoteFormEnhanceInstance } from '$app/server';
import { describe, expect, expectTypeOf, it, vi } from 'vitest';
import { Formy, type FormyOptions } from '../lib/index.js';

type Input = { name: string };
type Result = { message: string };

function fixture(options: Omit<FormyOptions<Input, Result>, 'form'>) {
	const attachment = Symbol('attachment');
	const attach = vi.fn();
	const issues = [{ message: 'Name is required', path: ['name'] }];
	const submission = Object.assign(Promise.resolve(false), { updates: vi.fn() });
	const submit = vi.fn(() => submission);
	const result = { message: 'Saved' };
	const fields = {
		allIssues: vi.fn((): typeof issues | undefined => issues),
		dirty: vi.fn(() => false)
	};
	const element = { isConnected: false };
	const instance = {
		fields,
		result,
		submit,
		element
	} as unknown as RemoteFormEnhanceInstance<Input, Result>;
	let enhance: RemoteFormEnhanceCallback<Input, Result> | undefined;
	let action = '?/remote=save';
	const keyed = { method: 'POST', action: '?/remote=save/keyed' };
	const forInstance = vi.fn(() => keyed);
	const native = {
		fields,
		result,
		submit,
		element,
		for: forInstance,
		enhance(callback: RemoteFormEnhanceCallback<Input, Result>) {
			enhance = callback;
			return {
				method: 'POST',
				get action() {
					return action;
				},
				[attachment]: attach
			};
		}
	} as unknown as RemoteForm<Input, Result>;
	const form = new Formy({ form: native, resetOnSuccess: false, ...options });

	return {
		form,
		native,
		keyed,
		forInstance,
		attachment,
		attach,
		fields,
		element,
		issues,
		result,
		submit,
		submission,
		setAction: (value: string) => {
			action = value;
		},
		enhancedSubmit: async () => {
			if (!enhance) throw new Error('Expected the form to be enhanced');
			await enhance(instance);
		}
	};
}

describe('Formy', () => {
	it('spreads only the native attributes and retains live access to the form', () => {
		const { form, attachment, attach, fields, setAction } = fixture({});
		setAction('?/remote=save&tab=profile');

		expect({ ...form }).toEqual({
			action: '?/remote=save&tab=profile',
			method: 'POST',
			[attachment]: attach
		});
		expect(form.fields).toBe(fields);
		expectTypeOf(form).toExtend<RemoteForm<Input, Result>>();
	});

	it('passes native enhancement through to SvelteKit', async () => {
		const onSubmit = vi.fn();
		const { form, enhancedSubmit, submit } = fixture({ onSubmit });
		const callback = vi.fn<RemoteFormEnhanceCallback<Input, Result>>();

		expect(form.enhance(callback)).toMatchObject({ method: 'POST', action: '?/remote=save' });
		await enhancedSubmit();

		expect(callback).toHaveBeenCalledOnce();
		expect(onSubmit).not.toHaveBeenCalled();
		expect(submit).not.toHaveBeenCalled();
	});

	it('returns the native instance for a keyed form', () => {
		type KeyedInput = Input & { id: number };
		const { native, keyed, forInstance } = fixture({});
		const form = new Formy({ form: native as unknown as RemoteForm<KeyedInput, Result> });

		expectTypeOf(form).toExtend<RemoteForm<KeyedInput, Result>>();
		expect(form.for(42)).toBe(keyed);
		expect(forInstance).toHaveBeenCalledExactlyOnceWith(42);
		expect(forInstance.mock.contexts[0]).toBe(native);
	});

	it('reads the first issue and dirty state from the native field proxy', () => {
		const { form, fields, issues } = fixture({});

		expect(form.firstIssue).toBe(issues[0]);
		expect(form.dirty).toBe(false);

		fields.allIssues.mockReturnValue(undefined);
		fields.dirty.mockReturnValue(true);

		expect(form.firstIssue).toBeUndefined();
		expect(form.dirty).toBe(true);
	});

	it('requests an enhanced submission with the supplied submitter', () => {
		const { form, element } = fixture({});
		const submitter = {} as HTMLElement;
		const requestSubmit = vi.fn();
		vi.stubGlobal('HTMLFormElement', { prototype: { requestSubmit } });

		try {
			form.submitEnhanced(submitter);

			expect(requestSubmit).toHaveBeenCalledExactlyOnceWith(submitter);
			expect(requestSubmit.mock.contexts[0]).toBe(element);
		} finally {
			vi.unstubAllGlobals();
		}
	});

	it('runs success and finally after a submission with query updates', async () => {
		const onSuccess = vi.fn();
		const onFinally = vi.fn();
		const { enhancedSubmit, submission, result } = fixture({
			onSuccess,
			onFinally,
			updates: () => []
		});
		submission.updates.mockResolvedValue(true);

		await enhancedSubmit();

		expect(submission.updates).toHaveBeenCalledExactlyOnceWith();
		expect(onSuccess).toHaveBeenCalledWith(expect.objectContaining({ status: 'success', result }));
		expect(onSuccess).toHaveBeenCalledBefore(onFinally);
		expect(onFinally).toHaveBeenCalledWith(expect.objectContaining({ status: 'success', result }));
	});

	it('passes native validation issues to failure and finally', async () => {
		const onFail = vi.fn();
		const onFinally = vi.fn();
		const { enhancedSubmit, issues } = fixture({ onFail, onFinally });

		await enhancedSubmit();

		expect(onFail).toHaveBeenCalledWith(expect.objectContaining({ status: 'fail', issues }));
		expect(onFinally).toHaveBeenCalledWith(expect.objectContaining({ status: 'fail', issues }));
	});

	it('runs finally when onSubmit cancels the submission', async () => {
		const onFinally = vi.fn();
		const { enhancedSubmit, submit } = fixture({
			onSubmit: () => Promise.resolve(false),
			onFinally
		});

		await enhancedSubmit();

		expect(submit).not.toHaveBeenCalled();
		expect(onFinally).toHaveBeenCalledWith(expect.objectContaining({ status: 'cancelled' }));
	});

	it('passes request errors to onError and finally', async () => {
		const error = new Error('Request failed');
		const onError = vi.fn();
		const onFinally = vi.fn();
		const { enhancedSubmit, submit } = fixture({ onError, onFinally });
		submit.mockImplementation(() => {
			throw error;
		});

		await enhancedSubmit();

		expect(onError).toHaveBeenCalledWith(expect.objectContaining({ status: 'error', error }));
		expect(onFinally).toHaveBeenCalledWith(expect.objectContaining({ status: 'error', error }));
	});

	it('preserves a successful submission when onSuccess throws', async () => {
		const error = new Error('Success hook failed');
		const onError = vi.fn();
		const onHookError = vi.fn();
		const onFinally = vi.fn(() => Promise.reject(new Error('Cleanup failed')));
		const { enhancedSubmit, submit, result } = fixture({
			onSuccess: () => Promise.reject(error),
			onError,
			onHookError,
			onFinally
		});
		submit.mockReturnValueOnce(Object.assign(Promise.resolve(true), { updates: vi.fn() }));

		await enhancedSubmit();

		const outcome = { status: 'success', result };
		expect(onError).not.toHaveBeenCalled();
		expect(onHookError).toHaveBeenNthCalledWith(
			1,
			expect.objectContaining({ hook: 'onSuccess', error, outcome })
		);
		expect(onFinally).toHaveBeenCalledWith(expect.objectContaining(outcome));
		expect(onHookError).toHaveBeenNthCalledWith(
			2,
			expect.objectContaining({ hook: 'onFinally', outcome })
		);
	});

	it('propagates an unhandled outcome hook error and releases the submission guard', async () => {
		const error = new Error('Success hook failed');
		const onSuccess = vi.fn().mockRejectedValueOnce(error);
		const onError = vi.fn();
		const onFinally = vi.fn();
		const { enhancedSubmit, result, submit } = fixture({ onSuccess, onError, onFinally });
		submit.mockReturnValue(Object.assign(Promise.resolve(true), { updates: vi.fn() }));

		await expect(enhancedSubmit()).rejects.toBe(error);
		await enhancedSubmit();

		expect(onSuccess).toHaveBeenCalledTimes(2);
		expect(onError).not.toHaveBeenCalled();
		expect(onFinally).toHaveBeenCalledWith(expect.objectContaining({ status: 'success', result }));
	});

	it('cancels overlapping enhanced and direct submissions on the same native form', async () => {
		const onSuccess = vi.fn();
		const onFinally = vi.fn();
		const { enhancedSubmit, native, result, submit } = fixture({ onSuccess, onFinally });
		const pending = Promise.withResolvers<boolean>();
		submit.mockReturnValueOnce(Object.assign(pending.promise, { updates: vi.fn() }));

		const first = enhancedSubmit();
		await vi.waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
		await enhancedSubmit();
		const secondWrapper = new Formy({ form: native });
		await expect(secondWrapper.submit().updates()).resolves.toBe(false);

		expect(submit).toHaveBeenCalledTimes(1);
		expect(onFinally).toHaveBeenNthCalledWith(1, expect.objectContaining({ status: 'cancelled' }));
		pending.resolve(true);
		await first;

		expect(onSuccess).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({ status: 'success', result })
		);
		await enhancedSubmit();
		expect(submit).toHaveBeenCalledTimes(2);
	});

	it('keeps direct query updates and releases the guard after rejection', async () => {
		const onFinally = vi.fn();
		const { form, enhancedSubmit, submit } = fixture({ onFinally });
		const pending = Promise.withResolvers<boolean>();
		const updates = vi.fn(() => pending.promise);
		submit.mockReturnValueOnce(Object.assign(pending.promise, { updates }));

		const direct = form.submit().updates();
		await enhancedSubmit();
		expect(updates).toHaveBeenCalledExactlyOnceWith();
		expect(submit).toHaveBeenCalledTimes(1);
		expect(onFinally).toHaveBeenCalledWith(expect.objectContaining({ status: 'cancelled' }));

		const error = new Error('Request failed');
		pending.reject(error);
		await expect(direct).rejects.toBe(error);
		await enhancedSubmit();
		expect(submit).toHaveBeenCalledTimes(2);
	});
});
