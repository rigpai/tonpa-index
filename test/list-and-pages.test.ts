import assert from 'node:assert/strict';
import { access, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'vitest';
import { refusal, said, sha256 } from '../src/corpus.ts';
import { ASSETS, stylesheet, writeDesign } from '../src/design.ts';
import { parseList, readList } from '../src/list.ts';
import { about, home, missing } from '../src/page.ts';

// ── the list ────────────────────────────────────────────────────────────────

test('the committed list is valid, and lists these corpora', async () => {
	assert.deepEqual(
		(await readList()).map(({ id }) => id),
		[
			'goedelsoup/city-engine',
			'goedelsoup/civic-infrastructure',
			'goedelsoup/klik-klak',
			'goedelsoup/traffic-design',
			'goedelsoup/travel-demand',
			'goedelsoup/urban-environment-health',
			'goedelsoup/urban-land-markets',
		],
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
	// The site's own files are there.
	assert.throws(list(`${ASSETS}/a.json`, good), /has to be corpora/);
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

const read = (path: string) =>
	readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const options = { site: 'https://t.example', style: `${ASSETS}/site.css?v=1` };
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
const release = { tag: 'v1', bundle: '', sha256: '' };
const pages = {
	'': home([entry], options),
	'about/': about(options),
	'o/a/node/x/gone/': missing(options),
};

test('the masthead links the tonpa logo alone and lets readers skip navigation', () => {
	for (const page of Object.values(pages)) {
		assert.match(
			page,
			/<a class="site"[^>]*>\s*<picture>.*<\/picture>\s*<\/a>/,
		);
		assert.match(page, /href="#content">Skip to content<\/a>/);
		assert.match(page, /<main id="content" tabindex="-1">/);
	}
});

test('the index keeps counts and dates visible when details are closed', () => {
	const page = pages[''];
	assert.match(page, />1 corpus</);
	assert.match(home([entry, entry], options), />2 corpora</);
	const [visible, details] = page.split('<details>');
	assert.match(visible, /1,234/);
	assert.match(visible, /<time datetime="2026-12-30">Dec 30, 2026<\/time>/);
	assert.match(
		details,
		/<summary>Details<span[^>]*> for &lt;b&gt;<\/span><\/summary>/,
	);
	assert.match(details, /<dt>License<\/dt><dd data-search="License">MIT<\/dd>/);
	assert.match(details, /<dt>Source<\/dt><dd data-search="Source">/);
	assert.match(details, /\/commit\/abcdef0123456789/);
});

test('the static index shows all rows and hides controls until search is ready', () => {
	const page = home([entry, { ...entry, notes: 0 }], options);
	assert.match(page, /<search hidden/);
	assert.match(page, /type="search" aria-label="Search corpora"/);
	assert.match(page, /role="status">2 corpora/);
	assert.match(
		page,
		/<button type="button" aria-label="Clear search" hidden>Clear<\/button>/,
	);
	assert.doesNotMatch(page, /No matches|No corpora listed yet/);
	assert.equal(page.match(/<section class="corpus"/g)?.length, 2);
	assert.match(page, /data-notes="0"/);
	assert.match(page, /data-updated="2026-12-30T04:00:00.000Z"/);
	assert.match(home([], options), /role="status">No corpora listed yet\./);
});

test('the static list starts in title order without reordering index.json', () => {
	const corpora = [
		{ ...entry, title: 'Zebra' },
		{
			...entry,
			title: 'apple',
			id: 'o/b',
			repository: 'https://github.com/o/b',
		},
	];
	const page = home(corpora, options);
	assert.deepEqual(
		Array.from(page.matchAll(/<h2><a [^>]+>([^<]+)<\/a>/g), (m) => m[1]),
		['apple', 'Zebra'],
	);
	assert.equal(corpora[0].title, 'Zebra');
});

test('the pages escape text, and offer an install only for a release', () => {
	const without = pages[''];
	assert.match(without, /&lt;b&gt;/);
	assert.match(without, /x &amp; y/);
	assert.match(without, /1,234/);
	assert.match(without, /December 30, 2026/);
	assert.match(without, /<p class="address">t\.example\/<wbr>o\/<wbr>a</);
	assert.doesNotMatch(without, /tonpa add|Release/);
	assert.match(home([{ ...entry, release }], options), /tonpa add o\/a</);
	const elsewhere = home([{ ...entry, hosted: false, address: null }], options);
	assert.match(elsewhere, /<h2><a href="https:\/\/github\.com\/o\/a">/);
	assert.match(elsewhere, /<p class="address">github\.com\/<wbr>o\/<wbr>a</);
});

test("every file that a page loads is one of the site's own, and is there", async () => {
	const out = await mkdtemp(join(tmpdir(), 'tonpa-design-'));
	try {
		const style = await writeDesign(out);
		for (const file of [
			'logo.svg',
			'logo-dark.svg',
			'favicon.svg',
			'app-icon-180.png',
			'social.png',
		]) {
			assert.deepEqual(
				await readFile(join(out, ASSETS, file)),
				await readFile(
					new URL(`../vendor/tonpa/design/assets/${file}`, import.meta.url),
				),
				file,
			);
		}
		const load = async (address: string, from: string) => {
			const url = new URL(address, from);
			assert.equal(url.origin, options.site, address);
			await access(join(out, url.pathname));
			return url.href;
		};
		for (const [path, text] of Object.entries({
			...pages,
			'': home([entry], { ...options, style }),
		})) {
			assert.match(text, /alt="tonpa" width="85" height="24"/);
			assert.doesNotMatch(text, /<style|style=/);
			if (path === '') {
				const script = await readFile(join(out, ASSETS, 'search.js'));
				const hash = Buffer.from(sha256(script), 'hex').toString('base64');
				assert.ok(text.includes(`script-src 'sha256-${hash}'`));
				assert.ok(text.includes(`integrity="sha256-${hash}"`));
				assert.match(
					text,
					/<script defer src="\.\/_assets\/search\.js\?v=\w+"/,
				);
			} else assert.doesNotMatch(text, /<script|script-src/);
			const loads = [
				...text.matchAll(/(?:src|srcset)="([^"]+)"|<link [^>]*href="([^"]+)"/g),
				...text.matchAll(/og:image" content="([^"]+)"/g),
			].map(([, a, b]) => a ?? b);
			assert.equal(loads.length, path ? 6 : 7, path);
			for (const address of loads)
				await load(address, `${options.site}/${path}`);
		}
		const css = await readFile(join(out, ASSETS, 'site.css'), 'utf8');
		assert.doesNotMatch(css, /@import/);
		const fonts = [...css.matchAll(/url\('?([^')]+)'?\)/g)];
		assert.ok(fonts.length);
		for (const [, address] of fonts)
			await load(address, `${options.site}/${style}`);
	} finally {
		await rm(out, { recursive: true, force: true });
	}
});

for (const bundle of ['rigpai', 'tonpa']) {
	test(`the ${bundle} files are as released by rigpai/design`, async () => {
		const root = new URL(`../vendor/${bundle}/`, import.meta.url);
		const sums = (await read(`vendor/${bundle}/SHA256SUMS`)).trim().split('\n');
		const stated = Object.fromEntries(
			sums.map((line) => line.split('  ').toReversed()),
		);
		const found: Record<string, string> = {};
		for (const file of await readdir(root, {
			recursive: true,
			withFileTypes: true,
		})) {
			if (!file.isFile() || file.name === 'SHA256SUMS') continue;
			const path = join(file.parentPath, file.name);
			found[relative(fileURLToPath(root), path)] = sha256(await readFile(path));
		}
		assert.deepEqual(found, stated);
	});
}

test('text has a contrast of at least 4.5 to 1, in light and dark', async () => {
	const css = await stylesheet();
	const own = await read('src/site.css');
	assert.doesNotMatch(own, /#[\da-f]{3,8}\b|rgb|hsl|oklch|light-dark/i);
	const values = (text: string) =>
		Object.fromEntries(
			[...text.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(([, k, v]) => [k, v]),
		);
	// Several files have a dark block. `[data-theme]` forces a scheme, which this site never does.
	const isDark =
		/@media \(prefers-color-scheme: dark\) \{\s*:root:not\(\[data-theme\]\) \{([^}]*)\}\s*\}/g;
	const light = values(
		css.replace(isDark, '').replace(/\[data-theme="dark"\] \{[^}]*\}/g, ''),
	);
	const dark = {
		...light,
		...values([...css.matchAll(isDark)].map(([, block]) => block).join('\n')),
	};
	assert.notEqual(light['--surface-base'], dark['--surface-base']);
	for (const name of own.matchAll(/var\((--[\w-]+)\)/g))
		assert.ok(light[name[1]], `${name[1]} is not in the design`);

	const luminance = (scheme: Record<string, string>, name: string): number => {
		const value = scheme[name];
		const other = value.match(/^var\((--[\w-]+)\)$/)?.[1];
		if (other) return luminance(scheme, other);
		assert.match(value, /^#[\da-f]{6}$/, name);
		return [1, 3, 5]
			.map((i) => Number.parseInt(value.slice(i, i + 2), 16) / 255)
			.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
			.reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
	};
	const pairs = {
		'--surface-base': ['primary', 'secondary', 'link', 'link-hover', 'accent'],
		'--surface-raised': ['primary', 'secondary'],
		'--surface-overlay': ['primary', 'secondary', 'link', 'link-hover'],
		'--surface-accent': ['primary', 'accent'],
		'--match-bg': ['--match-fg'],
	};
	for (const scheme of [light, dark])
		for (const [behind, texts] of Object.entries(pairs))
			for (const text of texts) {
				const [low, high] = [
					text.startsWith('--') ? text : `--text-${text}`,
					behind,
				]
					.map((name) => luminance(scheme, name))
					.toSorted((a, b) => a - b);
				const ratio = (high + 0.05) / (low + 0.05);
				assert.ok(ratio >= 4.5, `${text} on ${behind}: ${ratio.toFixed(2)}`);
			}
	// A background that is not in the list above has not been measured.
	for (const [, name] of own.matchAll(/background: var\((--[\w-]+)\)/g))
		assert.ok(name in pairs, `${name} is not measured`);
});
