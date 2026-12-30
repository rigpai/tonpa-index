import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'vitest';
import { refusal, said } from '../src/corpus.ts';
import { parseList, readList } from '../src/list.ts';
import { about, home, missing } from '../src/page.ts';

// ── the list ────────────────────────────────────────────────────────────────

test('the committed list is valid, and lists klik-klak', async () => {
	assert.deepEqual(
		(await readList()).map(({ id }) => id),
		['goedelsoup/klik-klak'],
	);
});

test('a bad file in the list is refused', () => {
	const good = {
		repository: 'o/a',
		title: 'a',
		description: 'b',
		license: 'MIT',
	};
	const list = (path: string, entry: object) => () =>
		parseList({ [path]: JSON.stringify(entry) });
	assert.equal(list('o/a.json', good)()[0].id, 'o/a');
	for (const path of [
		'a.json',
		'O/a.json',
		'o/../a.json',
		'o/a.txt',
		'o/b/a.json',
		'-o/a.json',
		'o/.a.json',
		'.DS_Store',
	])
		assert.throws(list(path, good), /has to be corpora/, path);
	assert.throws(list('about/a.json', good), /cannot be an owner/);
	assert.throws(list('o/a.json', { ...good, license: undefined }), /license/);
	assert.throws(list('o/a.json', { ...good, license: '' }), /license/);
	assert.throws(list('o/a.json', { ...good, extra: 1 }), /additional/);
	assert.throws(list('o/a.json', { ...good, description: 'a\nb' }), /descr/);
	for (const repository of ['https://github.com/o/a', 'o/a/b', '--x/a', 'o/..'])
		assert.throws(list('o/a.json', { ...good, repository }), /repository/);
	assert.throws(() => parseList({ 'o/a.json': '{' }), /not JSON/);
	assert.throws(
		() =>
			parseList({
				'o/a.json': JSON.stringify(good),
				'o/b.json': JSON.stringify({ ...good, repository: 'O/A' }),
			}),
		/same repository/,
	);
});

const why = (...args: Parameters<typeof refusal>) => refusal(...args) ?? '';

test('a bundle is refused unless it is committed, identified and at this address', () => {
	const address = 'https://t.example/me/a';
	const site = 'https://t.example';
	const text = (base?: string, more = '') =>
		`${base ? `public_base: "${base}"\n` : ''}genesis_hash: "abc"\n${more}`;
	const hosted = { address, site };
	assert.equal(refusal(text(address), hosted), undefined);
	assert.match(why(text(), hosted), /public_base is unset/);
	assert.match(why(text(`${site}/me/b`), hosted), /me\/b,/);
	assert.match(why(text(address, 'uncommitted: true\n'), hosted), /uncom/);
	assert.match(why(`public_base: "${address}"\n`, hosted), /no genesis/);
	assert.match(
		why(`public_base: "${address}"\ngenesis_hash: null\n`, hosted),
		/no genesis/,
	);
	assert.match(why(text(address), { ...hosted, genesis: 'd' }), /differen/);
	// One that is only listed may have its own address or none, and may not claim one here.
	assert.equal(refusal(text(), { site }), undefined);
	assert.equal(refusal(text('https://t.example.org/a'), { site }), undefined);
	assert.match(why(text(`${site}/me/a`), { site }), /does not host/);
});

test('text from a corpus cannot command the runner', () => {
	assert.doesNotMatch(said({ message: '::add-mask::x' }), /::/);
});

// ── the pages ───────────────────────────────────────────────────────────────

const css = await readFile(new URL('../src/site.css', import.meta.url), 'utf8');

test('the pages escape text, load nothing, and offer an install only for a release', () => {
	const entry = {
		id: 'o/a',
		repository: 'https://github.com/o/a',
		title: '<b>',
		description: 'x & y',
		license: 'MIT',
		hosted: true,
		address: 'https://t.example/o/a',
		yidam: '1',
		genesis_hash: 'abc',
		files_sha256: null,
		notes: 1234,
		commit: 'abcdef0123456789',
		committed_at: '2026-12-29T23:00:00-05:00',
		release: null,
	};
	const without = home([entry], { css });
	assert.match(without, /&lt;b&gt;/);
	assert.match(without, /x &amp; y/);
	assert.match(without, /1,234/);
	assert.match(without, /December 30, 2026/);
	assert.doesNotMatch(without, /tonpa add/);
	const release = { tag: 'v1', bundle: '', sha256: '' };
	assert.match(home([{ ...entry, release }], { css }), /tonpa add o\/a</);
	for (const page of [
		without,
		about({ css }),
		missing('https://t.example', { css }),
	])
		assert.doesNotMatch(page, /<script|<img|src=|@import|url\(|stylesheet/);
});

test('text has a contrast of at least 4.5 to 1, in light and dark', () => {
	const colors = Object.fromEntries(
		[...css.matchAll(/--(\w+): light-dark\((#\w{6}), (#\w{6})\)/g)].map(
			([, name, ...pair]) => [name, pair],
		),
	);
	const luminance = (hex: string) =>
		[1, 3, 5]
			.map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255)
			.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
			.reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
	for (const scheme of [0, 1])
		for (const text of ['text', 'quiet', 'link'])
			for (const behind of ['page', 'panel']) {
				const [dark, light] = [colors[text], colors[behind]]
					.map((pair) => luminance(pair[scheme]))
					.toSorted((a, b) => a - b);
				const ratio = (light + 0.05) / (dark + 0.05);
				assert.ok(ratio >= 4.5, `${text} on ${behind}: ${ratio.toFixed(2)}`);
			}
});
