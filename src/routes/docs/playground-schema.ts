import z4 from 'zod/v4';

export const playgroundSchema = z4.object({
	name: z4.string().min(1, 'Name must be at least 1 character')
});
