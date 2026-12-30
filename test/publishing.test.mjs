import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { cp, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { validIndex } from '../src/list.mjs';
import {
	corpus,
	deploy,
	git,
	index,
	listed,
	origin,
	out,
	repositories,
	run,
} from './forge.mjs';

// ── what is published ───────────────────────────────────────────────────────

test('a hosted corpus is served here, and another one is only listed', async () => {
	const at = await corpus('me/a');
	await corpus('you/b', {
		'.yidam/config.toml': 'public_base = "https://b.example"\n',
	});
	await corpus('you/c', { '.yidam/config.toml': '' });
	assert.deepEqual(await run(['me/a', 'you/b', 'you/c']), []);
	const [a, b, c] = validIndex(await index()).corpora;
	assert.equal(a.address, `${origin}/site/me/a`);
	assert.equal(a.commit, git(at, 'rev-parse', 'HEAD'));
	assert.equal(a.genesis_hash, a.commit);
	assert.equal(a.notes, 2);
	assert.equal(a.release, null);
	assert.deepEqual([b.hosted, b.address], [false, 'https://b.example']);
	assert.deepEqual([c.hosted, c.address], [false, null]);
	assert.ok(existsSync(join(out, 'me/a/node/thing/two/index.html')));
	assert.ok(!existsSync(join(out, 'you/b')));
	for (const page of ['index.html', 'about/index.html', '404.html'])
		assert.ok(existsSync(join(out, page)));
});

test('a renamed corpus keeps its address', async () => {
	await corpus('me/old');
	await run(['me/old']);
	await deploy();
	await cp(join(repositories, 'me/old'), join(repositories, 'you/new'), {
		recursive: true,
	});
	assert.deepEqual(await run([listed('you/new', 'me/old')]), []);
	const [found] = (await index()).corpora;
	assert.equal(found.address, `${origin}/site/me/old`);
	assert.equal(found.repository, 'https://github.com/you/new');
	assert.ok(existsSync(join(out, 'me/old/node/thing/one/index.html')));
});

test('a corpus that is unchanged is copied, and one that was removed is gone', async () => {
	await corpus('me/a');
	await corpus('me/b');
	await run(['me/a', 'me/b']);
	const built = await readFile(join(out, 'me/a/bundle.yiz'));
	await deploy();
	// A bundle holds the time it was built, so building it again would give other bytes.
	await new Promise((later) => setTimeout(later, 1100));
	assert.deepEqual(await run(['me/a']), []);
	assert.deepEqual(await readFile(join(out, 'me/a/bundle.yiz')), built);
	assert.ok(!existsSync(join(out, 'me/b')));

	await corpus('me/a', { 'README.md': 'changed' });
	assert.deepEqual(await run(['me/a']), []);
	assert.notDeepEqual(await readFile(join(out, 'me/a/bundle.yiz')), built);
});
