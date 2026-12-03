import { form } from '$app/server';
import { playgroundSchema } from './playground-schema';

export const greet = form(playgroundSchema, ({ name }) => {
	return {
		message: `Hello, ${name}!`
	};
});
