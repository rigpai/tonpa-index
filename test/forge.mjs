// Builds small corpora with the real yidam. A local server stands in for GitHub's pages and releases, and for the live site.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, beforeEach } from 'node:test';
import { build } from '../src/build.mjs';
import { sha256 } from '../src/corpus.mjs';

export const root = await mkdtemp(join(tmpdir(), 'tonpa-index-test-'));
export const repositories = join(root, 'git');
export const live = join(root, 'live');
export const out = join(root, 'out');
export let origin;
/** What the server answers at a path, in place of what it would. */
export const answers = {};
export const clearAnswers = () => {
	for (const path of Object.keys(answers))
		Reflect.deleteProperty(answers, path);
};
const server = createServer(async (request, response) => {
	const path = decodeURIComponent(new URL(request.url, origin).pathname);
	const answer = answers[path];
	if (answer) {
		response.writeHead(answer.status ?? 200, answer.headers);
		return response.end(answer.body);
	}
	if (path.startsWith('/site/')) {
		const body = await readFile(join(live, path.slice(6))).catch(() => null);
		response.writeHead(body ? 200 : 404);
		return response.end(body);
	}
	response.writeHead(existsSync(join(repositories, path)) ? 200 : 404);
	response.end();
});
before(async () => {
	await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
	origin = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
	server.close();
	await rm(root, { recursive: true, force: true });
});
beforeEach(async () => {
	clearAnswers();
	for (const folder of [repositories, live, out])
		await rm(folder, { recursive: true, force: true });
});

export const git = (at, ...args) =>
	execFileSync(
		'git',
		[
			...['-C', at, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid'],
			...['-c', 'commit.gpgsign=false', ...args],
		],
		{ encoding: 'utf8' },
	).trim();
export const note = (other) =>
	`class: thing\nlabel: A thing\ndescription: One of two.\nlinks:\n  - target: ../thing/${other}.yml\n    relationship: beside\n`;

/** Commits `files` to the repository `name`, on top of a corpus that is accepted. Null removes a file. */
export async function corpus(name, files = {}) {
	const at = join(repositories, name);
	const fresh = !existsSync(at);
	if (fresh) {
		await mkdir(at, { recursive: true });
		git(at, 'init', '--quiet', '--initial-branch=main');
	}
	const accepted = {
		LICENSE: 'MIT License',
		'.yidam/publishable': 'Anyone, because it is a test.',
		'.yidam/config.toml': `public_base = "${origin}/site/${name}"\n`,
		'.yidam/corpus/thing.ont.yml': 'name: thing\ndescription: A thing.\n',
		'.yidam/corpus/thing/one.yml': note('two'),
		'.yidam/corpus/thing/two.yml': note('one'),
		// So that no two test corpora begin with the same commit.
		'README.md': name,
	};
	for (const [path, text] of Object.entries({
		...(fresh && accepted),
		...files,
	})) {
		if (text === null) await rm(join(at, path), { force: true });
		else {
			await mkdir(dirname(join(at, path)), { recursive: true });
			await writeFile(join(at, path), text);
		}
	}
	git(at, 'add', '--all');
	git(at, 'commit', '--quiet', '--allow-empty', '-m', 'genesis: a test');
	return at;
}
export const listed = (repository, id = repository) => ({
	id,
	repository,
	title: repository,
	description: 'A test.',
	license: 'MIT',
});
export const run = (names, options = {}) =>
	build({
		entries: names.map((n) => (typeof n === 'string' ? listed(n) : n)),
		config: { address: `${origin}/site`, hosted_owners: ['me'] },
		out,
		git: repositories,
		web: origin,
		...options,
	});
export const index = async (at = out) =>
	JSON.parse(await readFile(join(at, 'index.json'), 'utf8'));
export const deploy = async () => {
	await rm(live, { recursive: true, force: true });
	await cp(out, live, { recursive: true });
};
/** Publishes a release of `name` whose bundle is `bytes`. */
export function release(name, bytes, stated = sha256(bytes), tag = 'v1') {
	const at = `/${name}/releases/download/${tag}/bundle.yiz`;
	answers[`/${name}/releases/latest/download/bundle.yiz`] = {
		status: 302,
		headers: { location: `${origin}${at}` },
	};
	answers[at] = { body: bytes };
	if (stated) answers[`${at}.sha256`] = { body: `${stated}  bundle.yiz\n` };
}
