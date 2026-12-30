// Builds the site into out/. It reads public addresses only, and deploys nothing.
//
//   node src/build.ts [--fresh]
//
// `--fresh` builds every corpus without asking the live site what it holds, so never deploy such a build over a live site.
// $YIDAM names the binary, or `yidam` on PATH.
//
// A corpus that cannot be built keeps the copy that is live. The others are still built, and the exit status is 1. When
// going on could lose live pages, nothing is written: out/index.json is missing.
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { Refusal, head, latestRelease, make, said, version } from './corpus.ts';
import { writeDesign } from './design.ts';
import { readList, validIndex } from './list.ts';
import { keep, liveIndex } from './live.ts';
import { about, home, missing } from './page.ts';
import type {
	Config,
	Corpus,
	Entry,
	Expected,
	Facts,
	Index,
	Source,
} from './types.ts';

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const json = (value: Index) => `${JSON.stringify(value, null, '\t')}\n`;
const factsOf = (corpus: Corpus): Facts => ({
	hosted: corpus.hosted,
	address: corpus.address,
	notes: corpus.notes,
	commit: corpus.commit,
	committed_at: corpus.committed_at,
	yidam: corpus.yidam,
	genesis_hash: corpus.genesis_hash,
	files_sha256: corpus.files_sha256,
});

export interface Options extends Partial<Source> {
	entries: Entry[];
	config: Config;
	out: string;
	fresh?: boolean;
}

/**
 * Builds `entries` into `out`, and returns what went wrong, as text. Throws when no site should be deployed.
 *
 * `config` is config.json. `git` and `web` say where the repositories and their releases are, which tests change.
 */
export async function build({
	entries,
	config,
	out,
	fresh = false,
	git = 'https://github.com',
	web = 'https://github.com',
}: Options): Promise<string[]> {
	await rm(out, { recursive: true, force: true });
	await mkdir(out, { recursive: true });
	const { rehearsal } = config;
	const site = rehearsal ?? config.address;
	const from = { git, web, rehearsal: Boolean(rehearsal) };
	const live = fresh ? null : await liveIndex(site);
	if (live && live.format_version !== 1)
		throw new Error(`the live index.json has format ${live.format_version}`);
	if (rehearsal && live && !live.rehearsal)
		throw new Error(
			'the real site is live, so this must not replace it with a rehearsal. Remove "rehearsal" from config.json',
		);
	// A rehearsal's pages were built from an altered copy, so the real site never keeps them.
	const before = live && !live.rehearsal === !rehearsal ? live.corpora : [];

	const work = await mkdtemp(join(tmpdir(), 'tonpa-index-'));
	const problems: string[] = [];
	const corpora: Corpus[] = [];
	try {
		for (const entry of entries) {
			const { id, repository, ...stated } = entry;
			const report = (error: unknown) => problems.push(`${id}: ${said(error)}`);
			const old = before.find((corpus) => corpus.id === id);
			// By its path here and not its repository, so that a corpus stays hosted if it moves to another owner.
			const hosted = config.hosted_owners.includes(id.split('/')[0] ?? '');
			const expected: Expected = {
				address: hosted ? `${config.address}/${id}` : undefined,
				site: config.address,
				genesis: old?.genesis_hash,
			};
			const pages = join(out, id);
			const clone = join(work, id);
			const clear = () => rm(pages, { recursive: true, force: true });
			const copyLive = async (corpus: Corpus) => {
				await clear();
				if (corpus.hosted) await keep(site, id, corpus.files_sha256, pages);
				return factsOf(corpus);
			};

			let facts: Facts | undefined;
			let outcome = 'built';
			try {
				const commit = await head(repository, from);
				if (
					old?.commit === commit &&
					old.yidam === (await version()) &&
					old.hosted === hosted &&
					(!hosted || old.address === expected.address)
				) {
					// If the live copy is damaged, it is built again.
					facts = await copyLive(old).catch(async (error: unknown) => {
						console.log(`${id}: built again, because ${said(error)}`);
						await clear();
						return undefined;
					});
					if (facts) outcome = 'unchanged';
				}
				if (!facts) {
					await mkdir(pages, { recursive: true });
					facts = await make(entry, expected, from, clone, pages);
				}
			} catch (error) {
				report(error);
				await clear();
				outcome = old ? 'kept as it was' : 'left out';
				// If this fails too, the whole build stops, so that the pages stay up.
				if (old) facts = await copyLive(old);
			} finally {
				await rm(clone, { recursive: true, force: true });
			}
			console.log(`${id}: ${outcome}`);
			if (!facts) continue;
			if (!facts.hosted) await clear();

			const release = await latestRelease(
				repository,
				{ ...expected, genesis: facts.genesis_hash },
				from,
				work,
			).catch((error) => {
				report(error);
				// A release that is refused is left out. One that could not be read today is still there.
				return error instanceof Refusal ? null : (old?.release ?? null);
			});
			corpora.push({
				id,
				repository: `https://github.com/${repository}`,
				...stated,
				...facts,
				release,
			});
		}
	} finally {
		await rm(work, { recursive: true, force: true });
	}
	if (!corpora.length)
		throw new Error(['no corpus could be built', ...problems].join('\n'));

	const index = validIndex({
		format_version: 1,
		license: 'CC0-1.0',
		...(rehearsal && { rehearsal: true }),
		corpora,
	});
	const aboutFolder = join(out, 'about');
	await mkdir(aboutFolder, { recursive: true });
	const style = await writeDesign(out);
	const page = { site, style, rehearsal: Boolean(rehearsal) };
	await writeFile(join(out, 'index.html'), home(corpora, page));
	await writeFile(join(aboutFolder, 'index.html'), about(page));
	await writeFile(join(out, '404.html'), missing(page));
	await writeFile(
		join(out, 'index.schema.json'),
		await readFile(here('../schema/index.schema.json')),
	);
	// Last, because the workflow deploys only when it is there.
	await writeFile(join(out, 'index.json'), json(index));
	return problems;
}

async function main() {
	const { values } = parseArgs({ options: { fresh: { type: 'boolean' } } });
	// Before anything can fail, so that an older build is never mistaken for this one.
	await rm(here('../out'), { recursive: true, force: true });
	const pinned = (await readFile(here('../mise.toml'), 'utf8')).match(
		/yidam" = \{ version = "([^"]+)"/,
	)?.[1];
	if ((await version()) !== pinned)
		throw new Error(
			`mise.toml pins yidam ${pinned}, not ${await version()}. Run this through mise`,
		);
	const problems = await build({
		entries: await readList(),
		config: JSON.parse(await readFile(here('../config.json'), 'utf8')),
		out: here('../out'),
		fresh: values.fresh ?? false,
	});
	for (const problem of problems) console.error(problem);
	if (problems.length) process.exitCode = 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url))
	main().catch((error) => {
		console.error(said(error));
		process.exitCode = 1;
	});
