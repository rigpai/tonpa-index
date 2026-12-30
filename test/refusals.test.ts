import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'vitest';
import {
	answers,
	corpus,
	index,
	note,
	origin,
	out,
	root,
	run,
} from './forge.ts';

// ── what is refused ─────────────────────────────────────────────────────────

test('each corpus that may not be published is refused, and the others are built', async () => {
	const missing = '../thing/missing.yml';
	await corpus('me/good');
	await corpus('me/closed', { '.yidam/publishable': null });
	await corpus('me/silent', { '.yidam/publishable': ' \n' });
	await corpus('me/unlicensed', { LICENSE: null });
	await corpus('me/elsewhere', {
		'.yidam/config.toml': 'public_base = "https://elsewhere.example"\n',
	});
	await corpus('me/unset', { '.yidam/config.toml': '' });
	await corpus('me/broken', {
		'.yidam/corpus/thing/one.yml': note('two').replace(
			'../thing/two.yml',
			missing,
		),
	});
	await corpus('me/secret', {
		'.yidam/private-paths': '.yidam/corpus/thing\n',
	});
	const linked = await corpus('me/linked');
	await symlink('/etc/hosts', join(linked, '.yidam/corpus/thing/hosts.yml'));
	await corpus('me/linked');
	await corpus('me/moved');
	answers['/me/moved'] = {
		status: 301,
		headers: { location: `${origin}/you/moved` },
	};
	await corpus('you/claims', {
		'.yidam/config.toml': `public_base = "${origin}/site/you/claims"\n`,
	});

	const problems = await run([
		'me/closed',
		'me/silent',
		'me/unlicensed',
		'me/elsewhere',
		'me/unset',
		'me/broken',
		'me/secret',
		'me/linked',
		'me/moved',
		'me/private',
		'you/claims',
		'me/good',
	]);
	const expected = [
		[/^me\/closed: it has no \.yidam\/publishable/],
		[/^me\/silent: it has no \.yidam\/publishable/],
		[/^me\/unlicensed: it has no license/],
		[/^me\/elsewhere: its public_base is https: ?\/\/elsewhere/],
		[/^me\/unset: its public_base is unset/],
		[/^me\/broken: yidam graph-check failed/],
		[/^me\/secret: .*private-paths/s],
		[/^me\/linked: it has a symbolic link/],
		[/^me\/moved: me\/moved has moved to .*you\/moved/],
		[/^me\/private: me\/private is private, or does not exist/],
		[/^you\/claims: .*does not host/],
	];
	assert.equal(problems.length, expected.length, problems.join('\n'));
	expected.forEach(([pattern], i) => assert.match(problems[i], pattern));
	assert.deepEqual(
		(await index()).corpora.map(({ id }) => id),
		['me/good'],
	);
	assert.ok(existsSync(join(out, 'me/good/node/thing/one/index.html')));
	assert.ok(!existsSync(join(out, 'me/closed')));
	assert.ok(!existsSync(join(out, 'me/elsewhere')));
});

test('git is given no token and no saved login', async () => {
	const { YIDAM } = process.env;
	const spy = join(root, 'spy');
	await writeFile(spy, '#!/bin/sh\nenv >&2\nexit 1\n', { mode: 0o755 });
	await corpus('me/a');
	Object.assign(process.env, { YIDAM: spy, GITHUB_TOKEN: 'a-token' });
	try {
		await assert.rejects(run(['me/a'], { fresh: true }), (error: Error) => {
			assert.match(error.message, /GIT_CONFIG_GLOBAL=\/dev\/null/);
			assert.doesNotMatch(error.message, /a-token/);
			return true;
		});
	} finally {
		Reflect.deleteProperty(process.env, 'GITHUB_TOKEN');
		if (YIDAM) process.env.YIDAM = YIDAM;
		else Reflect.deleteProperty(process.env, 'YIDAM');
	}
});
