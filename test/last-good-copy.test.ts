import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'vitest';
import { sha256 } from '../src/corpus.ts';
import {
	answers,
	clearAnswers,
	corpus,
	deploy,
	git,
	index,
	live,
	note,
	origin,
	out,
	repositories,
	root,
	run,
} from './forge.ts';

test('a corpus that fails to build keeps its last good copy', async () => {
	const at = await corpus('me/a');
	await corpus('me/b');
	await run(['me/a', 'me/b']);
	await deploy();
	const [good] = (await index()).corpora;
	const bundle = await readFile(join(out, 'me/a/bundle.yiz'));

	await corpus('me/a', { '.yidam/corpus/thing/one.yml': note('missing') });
	await corpus('me/b', { 'README.md': 'changed' });
	const problems = await run(['me/a', 'me/b']);
	assert.equal(problems.length, 1);
	assert.match(problems[0], /^me\/a: yidam graph-check failed/);
	const [kept, other] = (await index()).corpora;
	assert.deepEqual(kept, good);
	assert.notEqual(kept.commit, git(at, 'rev-parse', 'HEAD'));
	assert.equal(
		other.commit,
		git(join(repositories, 'me/b'), 'rev-parse', 'HEAD'),
	);
	assert.deepEqual(await readFile(join(out, 'me/a/bundle.yiz')), bundle);
	assert.ok(existsSync(join(out, 'me/a/node/thing/one/index.html')));

	// Also when the repository is gone.
	await rm(at, { recursive: true });
	assert.match((await run(['me/a', 'me/b']))[0], /private, or does not exist/);
	assert.deepEqual((await index()).corpora[0], good);
});

test('another corpus cannot take over an address', async () => {
	const at = await corpus('me/a');
	await run(['me/a']);
	await deploy();
	const [good] = (await index()).corpora;
	await rm(at, { recursive: true });
	await corpus('me/a', { 'README.md': 'an impostor' });
	assert.match((await run(['me/a']))[0], /It is a different corpus/);
	assert.deepEqual((await index()).corpora, [good]);
});

test('nothing is written when live pages could be lost', async () => {
	const at = await corpus('me/a');
	const nothing = () => assert.ok(!existsSync(join(out, 'index.json')));
	await run(['me/a']);
	await deploy();

	answers['/site/index.json'] = { status: 503 };
	await assert.rejects(run(['me/a']), /answered 503/);
	nothing();
	clearAnswers();
	// An old answer from the CDN can say that there is no site.
	answers['/site/index.json'] = { status: 404 };
	await assert.rejects(run(['me/a']), /answered 404/);
	nothing();
	clearAnswers();

	// Damaged, and still possible to build: built again.
	await writeFile(join(live, 'me/a/web.config.json'), 'damaged');
	assert.deepEqual(await run(['me/a']), []);
	assert.notEqual(
		await readFile(join(out, 'me/a/web.config.json'), 'utf8'),
		'damaged',
	);
	// Damaged, and not possible to build.
	await rm(at, { recursive: true });
	await assert.rejects(run(['me/a']), /answered 404|has changed/);
	nothing();

	await assert.rejects(run(['me/none'], { fresh: true }), /no corpus could/);
	nothing();
});

test('an index and pages of different ages are not mixed', async () => {
	const at = await corpus('me/a');
	await run(['me/a']);
	await deploy();
	const old = await readFile(join(live, 'index.json'));
	await corpus('me/a', { 'README.md': 'changed' });
	await run(['me/a']);
	await deploy();
	// The CDN still has the index from before, and the corpus cannot be built.
	answers['/site/index.json'] = { body: old };
	await rm(at, { recursive: true });
	await assert.rejects(run(['me/a']), /ten minutes old/);
	assert.ok(!existsSync(join(out, 'index.json')));
});

test('a live inventory cannot write outside its corpus', async () => {
	await corpus('me/a');
	await run(['me/a']);
	await deploy();
	await rm(join(repositories, 'me/a'), { recursive: true });
	const inventory = JSON.stringify({ '../../../escaped': 'x' });
	await writeFile(join(live, 'me/a/files.json'), inventory);
	const listed = await index(live);
	listed.corpora[0].files_sha256 = sha256(inventory);
	await writeFile(join(live, 'index.json'), JSON.stringify(listed));
	await assert.rejects(run(['me/a']), /not a path inside/);
	assert.ok(!existsSync(join(root, 'escaped')));
});

test('a rehearsal changes the address in its copy only, and never mixes with the real site', async () => {
	const old = 'public_base = "https://old.example/a"\n';
	const at = await corpus('me/a', { '.yidam/config.toml': old });
	const config = {
		address: 'https://new.example',
		rehearsal: `${origin}/site`,
		hosted_owners: ['me'],
	};
	assert.deepEqual(await run(['me/a'], { config }), []);
	const found = await index();
	assert.equal(found.rehearsal, true);
	assert.equal(found.corpora[0].address, 'https://new.example/me/a');
	assert.equal(found.corpora[0].commit, git(at, 'rev-parse', 'HEAD'));
	assert.equal(await readFile(join(at, '.yidam/config.toml'), 'utf8'), old);
	assert.match(await readFile(join(out, 'index.html'), 'utf8'), /test copy/);
	await deploy();

	// The real site builds anew, and so refuses the address that the rehearsal overlooked.
	const real = { address: `${origin}/site`, hosted_owners: ['me'] };
	await assert.rejects(run(['me/a'], { config: real }), /old\.example/);
	await corpus('me/a', {
		'.yidam/config.toml': `public_base = "${origin}/site/me/a"\n`,
	});
	assert.deepEqual(await run(['me/a'], { config: real }), []);
	assert.equal((await index()).rehearsal, undefined);
	await deploy();
	await assert.rejects(run(['me/a'], { config }), /the real site is live/);
});
