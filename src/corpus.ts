// Reads one corpus from its public repository, checks it, and writes its pages. A corpus is untrusted: it is only ever
// data, and nothing in it is run.
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { Entry, Expected, Facts, Release, Source } from './types.ts';

const exec = promisify(execFile);
const MINUTE = 60_000;

/** A corpus or a release that may not be listed. Anything else that is thrown is a fault, such as a lost connection. */
export class Refusal extends Error {}

export const sha256 = (bytes: string | Uint8Array) =>
	createHash('sha256').update(bytes).digest('hex');

// Only what the tools need. No token reaches them, and git finds no saved login, so a private repository fails here
// whoever runs this.
const environment = {
	PATH: process.env.PATH,
	HOME: tmpdir(),
	TMPDIR: tmpdir(),
	GIT_TERMINAL_PROMPT: '0',
	GIT_CONFIG_GLOBAL: '/dev/null',
	GIT_CONFIG_SYSTEM: '/dev/null',
};
export const run = async (command: string, args: string[]) =>
	(
		await exec(command, args, {
			env: environment,
			maxBuffer: 64 * 1024 * 1024,
			timeout: 5 * MINUTE,
		})
	).stdout.trim();
export const yidam = (...args: string[]) =>
	run(process.env.YIDAM ?? 'yidam', args);

const field = (manifest: string, key: string): string | undefined => {
	const value = manifest.match(new RegExp(`^${key}: *(.*?) *$`, 'm'))?.[1];
	if (value === undefined || value === 'null') return undefined;
	return value.startsWith('"') ? JSON.parse(value) : value;
};
const readManifest = (bundle: string) =>
	run('tar', ['-xzOf', bundle, 'manifest.yml']);

/**
 * Why a bundle may not be listed, or undefined. `address` is where this index hosts the corpus. For one that it does not
 * host, `address` is undefined and `site` is this index's own address, which the corpus may not claim.
 */
export function refusal(
	manifest: string,
	{ address, site, genesis }: Expected,
): string | undefined {
	if (field(manifest, 'uncommitted') === 'true')
		return 'it was built from uncommitted edits';
	const base = field(manifest, 'public_base');
	if (address && base !== address)
		return `its public_base is ${base ?? 'unset'}, and it would be served at ${address}`;
	if (!address && base && `${base}/`.startsWith(`${site}/`))
		return `its public_base is ${base}, and this index does not host it`;
	const first = field(manifest, 'genesis_hash');
	if (!first) return 'it has no genesis_hash, so nothing identifies it';
	if (genesis && first !== genesis)
		return `its first commit is ${first}, and the corpus listed here began at ${genesis}. It is a different corpus`;
}
function assertAllowed(manifest: string, expected: Expected) {
	const why = refusal(manifest, expected);
	if (why) throw new Refusal(why);
}

/** The commit on the repository's default branch, once it is known to be public and still at this name. */
export async function head(repository: string, { git, web }: Source) {
	const page = await fetch(`${web}/${repository}`, {
		method: 'HEAD',
		redirect: 'manual',
		signal: AbortSignal.timeout(MINUTE),
	});
	if (page.status === 404)
		throw new Refusal(`${repository} is private, or does not exist`);
	// Git follows a renamed repository without a word, so ask the page.
	if (page.status >= 300 && page.status < 400)
		throw new Refusal(
			`${repository} has moved to ${page.headers.get('location')}. Change "repository" in its file, and leave the file where it is`,
		);
	if (!page.ok) throw new Error(`${web}/${repository} answered ${page.status}`);
	const line = await run('git', ['ls-remote', `${git}/${repository}`, 'HEAD']);
	const commit = line.split(/\s/)[0];
	if (!commit) throw new Refusal(`${repository} has no commits`);
	return commit;
}

/** Clones a corpus to `clone`, checks it and writes its pages to `out`. Returns what index.json says about it. */
export async function make(
	entry: Entry,
	expected: Expected,
	{ git, rehearsal }: Source & { rehearsal: boolean },
	clone: string,
	out: string,
): Promise<Facts> {
	// All of the history, because its first commit identifies it.
	await run('git', ['clone', '--quiet', `${git}/${entry.repository}`, clone]);
	const commit = await run('git', ['-C', clone, 'rev-parse', 'HEAD']);

	const tracked = await run('git', ['-C', clone, 'ls-files', '-s', '.yidam']);
	if (/^120000 /m.test(tracked))
		throw new Refusal(
			'it has a symbolic link in .yidam, which could lead outside it',
		);
	const reason = await readFile(join(clone, '.yidam', 'publishable'), 'utf8')
		// It is there and cannot be read, or it is not there. Either way nobody has opted in.
		.catch(() => '');
	if (!reason.trim())
		throw new Refusal(
			'it has no .yidam/publishable saying who may read it and why',
		);
	if (
		!(await readdir(clone)).some((name) => /^(licen[cs]e|copying)/i.test(name))
	)
		throw new Refusal('it has no license file');
	if (rehearsal && expected.address) await readdress(clone, expected.address);

	await yidam('graph-check', '--root', clone).catch((error) => {
		throw new Refusal(`yidam graph-check failed. ${said(error)}`);
	});
	await yidam('export', '--format', 'web', '--root', clone, '--out', out);
	const manifest = await readManifest(join(out, 'bundle.yiz'));
	assertAllowed(manifest, expected);

	const files = await inventory(out);
	await writeFile(join(out, 'files.json'), files);
	return {
		hosted: Boolean(expected.address),
		address: field(manifest, 'public_base') ?? null,
		notes: Number(field(manifest, 'instances')),
		commit,
		committed_at: await run('git', [
			'-C',
			clone,
			'log',
			'-1',
			'--format=%cI',
			commit,
		]),
		yidam: await version(),
		// `refusal` has seen that it is there.
		genesis_hash: field(manifest, 'genesis_hash') as string,
		files_sha256: expected.address ? sha256(files) : null,
	};
}

/** For a rehearsal: gives this copy the address it will have, before the corpus itself changes. */
async function readdress(clone: string, address: string) {
	const path = join(clone, '.yidam', 'config.toml');
	const config = await readFile(path, 'utf8').catch(() => '');
	const line = `public_base = "${address}"`;
	const old = /^public_base *=.*$/m;
	await writeFile(
		path,
		old.test(config) ? config.replace(old, line) : `${line}\n${config}`,
	);
	const as = [
		'-c',
		'user.name=rehearsal',
		'-c',
		'user.email=rehearsal@invalid',
	];
	await run('git', ['-C', clone, 'add', '.yidam/config.toml']);
	await run('git', [
		'-C',
		clone,
		...as,
		'commit',
		'--quiet',
		'--allow-empty',
		'-m',
		'rehearsal',
	]);
}

/** Every file of a corpus and its hash, so that a later build can copy these pages from the live site and check them. */
async function inventory(out: string) {
	const files: Record<string, string> = {};
	const found = await readdir(out, { recursive: true, withFileTypes: true });
	for (const f of found) {
		if (f.isDirectory()) continue;
		const path = join(f.parentPath, f.name);
		// GitHub Pages follows links when it packs a site, so one could publish a file of the build machine.
		if (!f.isFile()) throw new Refusal(`its pages hold a link, at ${f.name}`);
		files[path.slice(out.length + 1)] = sha256(await readFile(path));
	}
	return `${JSON.stringify(files, Object.keys(files).toSorted(), '\t')}\n`;
}

let known: string | undefined;
export async function version() {
	known ??= (await yidam('--version')).match(/^yidam (\S+)/)?.[1];
	if (!known) throw new Error('yidam --version names no version');
	return known;
}

const get = (url: string, options?: RequestInit) =>
	fetch(url, { signal: AbortSignal.timeout(5 * MINUTE), ...options });

/**
 * The latest release, or null when it has none that can be installed. It reads the address `yidam tonpa add` reads, and
 * not GitHub's API, which answers few questions without a login.
 */
export async function latestRelease(
	repository: string,
	expected: Expected,
	{ web }: Pick<Source, 'web'>,
	work: string,
): Promise<Release | null> {
	const latest = await get(
		`${web}/${repository}/releases/latest/download/bundle.yiz`,
		{ redirect: 'manual' },
	);
	if (latest.status === 404) return null;
	const bundle = latest.headers.get('location');
	const tag = bundle?.match(/\/releases\/download\/(.+)\/bundle\.yiz$/)?.[1];
	if (!bundle || !tag)
		throw new Error(
			`its latest release answered ${latest.status}, with no tag`,
		);

	const answer = await get(bundle);
	if (answer.status === 404) return null;
	if (!answer.ok) throw new Error(`${bundle} answered ${answer.status}`);
	const bytes = Buffer.from(await answer.arrayBuffer());
	const stated = await get(`${bundle}.sha256`);
	if (stated.status === 404)
		throw new Refusal(`release ${tag} has no bundle.yiz.sha256`);
	if (!stated.ok) throw new Error(`${bundle}.sha256 answered ${stated.status}`);
	const claim = (await stated.text()).trim().split(/\s/)[0];
	const hash = sha256(bytes);
	if (claim !== hash)
		throw new Refusal(
			`release ${tag} states the sha256 ${claim}, and its bundle has ${hash}`,
		);

	const file = join(work, 'release.yiz');
	await writeFile(file, bytes);
	try {
		assertAllowed(await readManifest(file), expected);
	} catch (error) {
		if (error instanceof Refusal)
			throw new Refusal(`release ${tag} is left out: ${error.message}`);
		throw error;
	} finally {
		await rm(file, { force: true });
	}
	return { tag: decodeURIComponent(tag), bundle, sha256: hash };
}

/** What went wrong, for the log. A corpus can put text here, so GitHub must not read it as a command to the runner. */
export const said = (error: unknown) =>
	String(
		(error as { stderr?: string }).stderr ||
			(error instanceof Error ? error.message : error),
	)
		.trim()
		.replaceAll('::', ': :');
