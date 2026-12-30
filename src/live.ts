// The site that is live now. GitHub Pages replaces everything on each deployment, so pages that are not built again are
// copied from there.
//
// GitHub's CDN may answer with a copy up to ten minutes old, also for an address that held nothing then, and nothing in a
// request changes that. So no answer is trusted by itself: index.json names the hash of a corpus's files.json, and that
// names the hash of each file.
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { sha256 } from './corpus.ts';
import type { Index } from './types.ts';

const PARALLEL = 8;

async function get(base: string, path: string) {
	const url = `${base}/${path.split('/').map(encodeURIComponent).join('/')}`;
	const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
	if (!response.ok) throw new Error(`${url} answered ${response.status}`);
	return Buffer.from(await response.arrayBuffer());
}

/** The live index.json. Throws when it is missing, because that can be an old answer, and guessing would lose pages. */
export async function liveIndex(base: string): Promise<Index> {
	return JSON.parse((await get(base, 'index.json')).toString());
}

/** Copies the live pages of the corpus `id` into `out`, and checks each one. `hash` is that of its files.json. */
export async function keep(
	base: string,
	id: string,
	hash: string | null,
	out: string,
) {
	const inventory = await get(base, `${id}/files.json`);
	if (sha256(inventory) !== hash)
		throw new Error(
			`the live ${id}/files.json is not the one that index.json names. One of them may be up to ten minutes old`,
		);
	const queue = Object.entries<string>(JSON.parse(inventory.toString()));
	const worker = async () => {
		for (let next = queue.shift(); next; next = queue.shift()) {
			const [path, expected] = next;
			if (path.split('/').some((part) => ['', '.', '..'].includes(part)))
				throw new Error(`${path} is not a path inside ${id}`);
			const bytes = await get(base, `${id}/${path}`);
			if (sha256(bytes) !== expected)
				throw new Error(`the live copy of ${id}/${path} has changed`);
			const file = join(out, path);
			await mkdir(dirname(file), { recursive: true });
			await writeFile(file, bytes);
		}
	};
	// All of them settle first, so that none still writes after this has failed.
	const done = await Promise.allSettled(
		Array.from({ length: PARALLEL }, worker),
	);
	for (const result of done)
		if (result.status === 'rejected') throw result.reason;
	await writeFile(join(out, 'files.json'), inventory);
}
