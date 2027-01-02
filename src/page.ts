// The three pages this site writes itself. Only the index enhances its static list with search.
import {
	ASSETS,
	artworkVersion,
	searchIntegrity,
	searchPath,
} from './design.ts';
import type { Corpus } from './types.ts';

const REPOSITORY = 'https://github.com/rigpai/tonpa-index';

const ENTITIES: Record<string, string> = {
	'&': '&amp;',
	'<': '&lt;',
	'>': '&gt;',
	'"': '&quot;',
};
const html = (text: string) => text.replace(/[&<>"]/g, (c) => ENTITIES[c] ?? c);
const mediumDate = new Intl.DateTimeFormat('en-US', {
	dateStyle: 'medium',
	timeZone: 'UTC',
});
const longDate = new Intl.DateTimeFormat('en-US', {
	dateStyle: 'long',
	timeZone: 'UTC',
});

interface Options {
	/** Where the site is served, with no final slash. */
	site: string;
	/** The stylesheet's address, from the site's root. */
	style: string;
	rehearsal?: boolean;
}

interface Page {
	title: string;
	/** Leads from the page to the home page. */
	up: string;
	/** Which item of the menu this page is. */
	here?: 'home' | 'about';
	intro?: string;
	body: string;
}

const page = (
	{ title, up, here, intro, body }: Page,
	{ site, style, rehearsal }: Options,
) => {
	const root = html(up);
	const assets = `${root}${ASSETS}`;
	const script =
		here === 'home'
			? `<script defer src="${root}${searchPath}" integrity="${searchIntegrity}"></script>\n`
			: '';
	const current = (item: Page['here']) =>
		item === here ? ' aria-current="page"' : '';
	return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'self'; font-src 'self'; img-src 'self'${script ? `; script-src '${searchIntegrity}'` : ''}">
<meta name="referrer" content="no-referrer">${rehearsal ? '\n<meta name="robots" content="noindex">' : ''}
<title>${html(title)} · tonpa index</title>
<meta property="og:title" content="${html(title)} · tonpa index">
<meta property="og:image" content="${html(site)}/${ASSETS}/social.png?v=${artworkVersion}">
<link rel="icon" href="${assets}/favicon.svg?v=${artworkVersion}">
<link rel="apple-touch-icon" href="${assets}/app-icon-180.png?v=${artworkVersion}">
<link rel="stylesheet" href="${root}${style}">
${script}</head>
<body>
<a class="skip" href="#content">Skip to content</a>
<header>
<a class="site" href="${root}">
<picture><source srcset="${assets}/logo-dark.svg?v=${artworkVersion}" media="(prefers-color-scheme: dark)"><img src="${assets}/logo.svg?v=${artworkVersion}" alt="tonpa" width="85" height="24"></picture>
</a>
<nav aria-label="Site">
<a href="${root}"${current('home')}>Corpora</a>
<a href="${root}about/"${current('about')}>About</a>
<a href="${REPOSITORY}">Source</a>
</nav>
</header>
<main id="content" tabindex="-1">
<div class="top">
<h1>${html(title)}</h1>${rehearsal ? '\n<p class="notice">This is a test copy. Do not cite or link to its addresses.</p>' : ''}${intro ? `\n<p>${intro}</p>` : ''}
</div>
${body}
</main>
<footer>
<p>The list is under <a href="https://creativecommons.org/publicdomain/zero/1.0/">CC0 1.0</a>. Each corpus has its own license.</p>
</footer>
</body>
</html>
`;
};

const row = (term: string, value: string, searchable = false) =>
	`<div><dt>${term}</dt><dd${searchable ? ` data-search="${term}"` : ''}>${value}</dd></div>`;

const entry = (corpus: Corpus) => {
	const { id, repository, title, license, license_note, commit } = corpus;
	const address = corpus.address ?? repository;
	const read = corpus.hosted ? `./${id}/` : address;
	const name = html(repository.replace('https://github.com/', ''));
	const date = new Date(corpus.committed_at);
	const rows = [
		row(
			'Revision',
			`<a href="${html(repository)}/commit/${html(commit)}">${html(commit.slice(0, 7))}</a>, ${longDate.format(date)}`,
		),
		row(
			'License',
			html(license_note ? `${license}. ${license_note}` : license),
			true,
		),
		row('Source', `<a href="${html(repository)}">${name}</a>`, true),
	];
	if (corpus.release) {
		rows.push(row('Release', `<samp>${html(corpus.release.tag)}</samp>`));
		rows.push(row('Install', `<code>yidam tonpa add ${name}</code>`));
	}
	return `<section class="corpus" data-notes="${corpus.notes}" data-updated="${date.toISOString()}">
<div class="what">
<div class="identity">
<h2><a href="${html(read)}">${html(title)}</a></h2>
<p class="address">${html(address.replace('https://', '')).replaceAll('/', '/<wbr>')}</p>
</div>
<p>${html(corpus.description)}</p>
</div>
<span class="count">${corpus.notes.toLocaleString('en-US')} <span class="unit">${corpus.notes === 1 ? 'note' : 'notes'}</span></span>
<span class="updated"><span class="unit">Updated </span><time datetime="${date.toISOString().slice(0, 10)}">${mediumDate.format(date)}</time></span>
<details>
<summary>Details<span class="sr"> for ${html(title)}</span></summary>
<dl class="facts">
${rows.join('\n')}
</dl>
</details>
</section>`;
};

/** `corpora` are the entries of index.json. */
export const home = (corpora: Corpus[], options: Options) =>
	page(
		{
			title: 'Corpora',
			up: './',
			here: 'home',
			intro:
				'Browse public Git repositories of linked notes kept with <a href="https://github.com/rigpai/yidam">yidam</a>. View the list as <a href="./index.json">index.json</a>.',
			body: `<div class="index">
<div class="bar">
<search hidden aria-label="Corpora">
<div class="query">
<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
<circle cx="10" cy="10" r="6.5"/><path d="m15 15 6 6"/>
</svg>
<input type="search" aria-label="Search corpora" placeholder="Search by title, owner or license">
<button type="button" aria-label="Clear search" hidden>Clear</button>
</div>
<select aria-label="Sort by">
<option value="title">Title A–Z</option>
<option value="recent">Recently updated</option>
<option value="notes">Most notes</option>
</select>
</search>
<div class="columns">
<div role="status">${corpora.length ? `${corpora.length} ${corpora.length === 1 ? 'corpus' : 'corpora'}` : 'No corpora listed yet.'}</div>
<span aria-hidden="true">Notes</span><span aria-hidden="true">Updated</span>
</div>
</div>
<div class="entries">
${corpora
	.toSorted((a, b) => a.title.localeCompare(b.title, 'en'))
	.map(entry)
	.join('\n')}
</div>
</div>`,
		},
		options,
	);

export const about = (options: Options) =>
	page(
		{
			title: 'About this index',
			up: '../',
			here: 'about',
			body: `<div class="prose">
<p>This is a list of addresses. Each entry says where a corpus lives, what it is, and how to install it.</p>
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
<p>Removing a corpus from the list removes its pages here. Copies that people have already downloaded cannot be recalled.</p>
</div>`,
		},
		options,
	);

/** Served at every address that holds nothing, so its links are absolute. */
export const missing = (options: Options) =>
	page(
		{
			title: 'Nothing here',
			up: `${options.site}/`,
			body: `<div class="prose">
<p>The note may have been renamed or removed since it was linked. <a href="${html(options.site)}/">See the corpora</a>, and search the one it came from.</p>
</div>`,
		},
		options,
	);
