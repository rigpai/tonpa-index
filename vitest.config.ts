import { defineConfig } from 'vitest/config';

// The tests build corpora with the real yidam, which takes seconds each.
export default defineConfig({
	test: { include: ['test/*.test.ts'], testTimeout: 60_000 },
});
