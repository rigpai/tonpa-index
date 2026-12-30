// The three pages this site writes itself. Each holds its own styles, so it needs no other file and works at any address.
import type { Corpus } from './types.ts';

const REPOSITORY = 'https://github.com/rigpai/tonpa-index';

const ENTITIES: Record<string, string> = {
	'&': '&amp;',
	'<': '&lt;',
	'>': '&gt;',
	'"': '&quot;',
};
const html = (text: string) => text.replace(/[&<>"]/g, (c) => ENTITIES[c] ?? c);
const inWords = (iso: string) =>
	new Intl.DateTimeFormat('en-US', {
		dateStyle: 'long',
		timeZone: 'UTC',
	}).format(new Date(iso));

interface Options {
	css: string;
	rehearsal?: boolean;
}

/** `up` leads from the page to the home page. */
const page = (
	{ title, up, body }: { title: string; up: string; body: string },
	{ css, rehearsal }: Options,
) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:">
<meta name="referrer" content="no-referrer">${rehearsal ? '\n<meta name="robots" content="noindex">' : ''}
<title>${html(title)} · tonpa index</title>
<link rel="icon" href="data:,">
<style>
${css}</style>
</head>
<body>
<header>
<nav aria-label="Site">
<a href="${html(up)}">Corpora</a>
<a href="${html(up)}about/">About</a>
<a href="${REPOSITORY}">Source</a>
</nav>
</header>
<main>
<h1>${html(title)}</h1>${rehearsal ? '\n<p class="notice">This is a test copy. Do not cite or link to its addresses.</p>' : ''}
${body}
</main>
<footer>
<p>The list is under <a href="https://creativecommons.org/publicdomain/zero/1.0/">CC0 1.0</a>. Each corpus has its own license.</p>
</footer>
</body>
</html>
`;

const row = (term: string, value: string) =>
	`<dt>${term}</dt><dd>${value}</dd>`;

const entry = (corpus: Corpus) => {
	const { id, repository, title, license, license_note, commit } = corpus;
	const read = corpus.hosted ? `./${id}/` : (corpus.address ?? repository);
	const rows = [
		row('Notes', corpus.notes.toLocaleString('en-US')),
		row(
			'Revision',
			`<a href="${html(repository)}/commit/${html(commit)}">${html(commit.slice(0, 7))}</a>, ${inWords(corpus.committed_at)}`,
		),
		row(
			'License',
			html(license_note ? `${license}. ${license_note}` : license),
		),
		row(
			'Source',
			`<a href="${html(repository)}">${html(repository.replace('https://github.com/', ''))}</a>`,
		),
	];
	if (corpus.release)
		rows.push(
			row('Release', html(corpus.release.tag)),
			row(
				'Install',
				`<code>yidam tonpa add ${html(repository.replace('https://github.com/', ''))}</code>`,
			),
		);
	return `<section>
<h2><a href="${html(read)}">${html(title)}</a></h2>
<p>${html(corpus.description)}</p>
<dl>
${rows.join('\n')}
</dl>
</section>`;
};

/** `corpora` are the entries of index.json. */
export const home = (corpora: Corpus[], options: Options) =>
	page(
		{
			title: 'Corpora',
			up: './',
			body: `<p>A corpus is a Git repository of linked notes, kept with <a href="https://github.com/goedelsoup/yidam">yidam</a>. These can be read, cited and installed. The same list is in <a href="./index.json">index.json</a>.</p>
${corpora.map(entry).join('\n')}`,
		},
		options,
	);

export const about = (options: Options) =>
	page(
		{
			title: 'About this index',
			up: '../',
			body: `<p>This is a list of addresses. Each entry says where a corpus lives, what it is, and how to install it.</p>
<p>It is not a registry. It does not own names, accept uploads, store bundles for installing or choose versions. Being listed does not mean that a corpus is correct.</p>

<h2>Installing a corpus</h2>
<p><code>yidam tonpa add owner/repo</code> installs a corpus from its own release on GitHub. yidam does not read this site, and keeps working when it is down.</p>
<p>The <code>sha256</code> in <a href="../index.json">index.json</a> is information. The <code>tonpa.lock</code> in your own corpus decides what is installed.</p>

<h2>Citing a note</h2>
<p>Each note in a corpus hosted here has an address, <code>/owner/repo/node/class/name</code>. It stays the same if the repository is renamed or moves.</p>

<h2>Adding a corpus</h2>
<p>Its owner opens a pull request with one small file. The corpus has to be public, state its license, say in <code>.yidam/publishable</code> who may read it and why, and pass <code>yidam graph-check</code>. <a href="${REPOSITORY}#adding-a-corpus">The steps are in the README</a>.</p>

<h2>Correcting or removing one</h2>
<p><a href="${REPOSITORY}/issues">Open an issue</a>, whether or not the corpus is yours. If the reason is private, leave it out and ask to be contacted. Mistakes in the notes are best reported to the corpus itself.</p>
<p>Removing a corpus from the list removes its pages here. Copies that people have already downloaded cannot be recalled.</p>`,
		},
		options,
	);

/** Served at every address that holds nothing, so its links are absolute. */
export const missing = (site: string, options: Options) =>
	page(
		{
			title: 'Nothing here',
			up: `${site}/`,
			body: `<p>The note may have been renamed or removed since it was linked. <a href="${html(site)}/">See the corpora</a>, and search the one it came from.</p>`,
		},
		options,
	);
