import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { latestRelease, sha256 } from '../src/corpus.mjs';
import {
	answers,
	clearAnswers,
	corpus,
	deploy,
	index,
	listed,
	note,
	origin,
	out,
	release,
	root,
	run,
} from './forge.mjs';

// ── releases ────────────────────────────────────────────────────────────────

test('a release is listed only when its bundle can be trusted', async () => {
	await corpus('me/a');
	await run(['me/a']);
	const good = await readFile(join(out, 'me/a/bundle.yiz'));
	const releaseOf = async () => {
		const problems = await run(['me/a'], { fresh: true });
		return [(await index()).corpora[0].release, problems.join()];
	};

	release('me/a', good, undefined, 'v1.0/x');
	assert.deepEqual(await releaseOf(), [
		{
			tag: 'v1.0/x',
			bundle: `${origin}/me/a/releases/download/v1.0/x/bundle.yiz`,
			sha256: sha256(good),
		},
		'',
	]);
	assert.match(
		await readFile(join(out, 'index.html'), 'utf8'),
		/yidam tonpa add me\/a</,
	);
	await deploy();

	release('me/a', good, sha256('other bytes'));
	let [found, problem] = await releaseOf();
	assert.equal(found, null);
	assert.match(problem, /states the sha256/);

	clearAnswers();
	release('me/a', good, null);
	[found, problem] = await releaseOf();
	assert.equal(found, null);
	assert.match(problem, /no bundle\.yiz\.sha256/);

	// Another corpus's bundle, attached by mistake.
	await corpus('me/b');
	await run(['me/b'], { fresh: true });
	release('me/a', await readFile(join(out, 'me/b/bundle.yiz')));
	[found, problem] = await releaseOf();
	assert.equal(found, null);
	assert.match(problem, /release v1 is left out/);

	// A release with no bundle is not a fault.
	clearAnswers();
	release('me/a', good);
	answers['/me/a/releases/download/v1/bundle.yiz'] = { status: 404 };
	assert.deepEqual(await releaseOf(), [null, '']);

	// One that cannot be read today is still there.
	answers['/me/a/releases/download/v1/bundle.yiz'] = { status: 503 };
	assert.match((await run(['me/a']))[0], /503/);
	assert.equal((await index()).corpora[0].release.tag, 'v1.0/x');
});

test('a release built from uncommitted edits is left out', async () => {
	const at = await corpus('me/a');
	await writeFile(
		join(at, '.yidam/corpus/thing/one.yml'),
		`${note('two')}# an edit\n`,
	);
	execFileSync(
		process.env.YIDAM ?? 'yidam',
		['export', '--format', 'web', '--root', at, '--out', join(root, 'dirty')],
		{ stdio: 'pipe' },
	);
	release('me/a', await readFile(join(root, 'dirty/bundle.yiz')));
	await assert.rejects(
		latestRelease(
			'me/a',
			{ address: `${origin}/site/me/a`, site: `${origin}/site` },
			{ web: origin },
			root,
		),
		/left out: it was built from uncommitted edits/,
	);
});
