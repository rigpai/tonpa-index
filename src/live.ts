// The site that is live now. GitHub Pages replaces everything on each deployment, so pages that are not built again are
// copied from there.
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { sha256 } from './corpus.ts';
import type { Index } from './types.ts';

const PARALLEL = 8;

async function get(base: string, path: string) {
	// The query makes the CDN fetch it anew. It would otherwise answer with a copy up to ten minutes old.
	const url = `${base}/${path.split('/').map(encodeURIComponent).join('/')}?at=${Date.now()}`;
	const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
	if (response.status === 404) return null;
	if (!response.ok) throw new Error(`${url} answered ${response.status}`);
	return Buffer.from(await response.arrayBuffer());
}

/** The live index.json, or null when there is no site yet. Any other answer throws, because guessing would lose pages. */
export async function liveIndex(base: string): Promise<Index | null> {
	const bytes = await get(base, 'index.json');
	return bytes && JSON.parse(bytes.toString());
}

/** Copies the live pages of the corpus `id` into `out`, and checks each one. */
export async function keep(base: string, id: string, out: string) {
	const inventory = await get(base, `${id}/files.json`);
	if (!inventory) throw new Error(`${base}/${id}/files.json is missing`);
	const queue = Object.entries<string>(JSON.parse(inventory.toString()));
	const worker = async () => {
		for (let next = queue.shift(); next; next = queue.shift()) {
			const [path, hash] = next;
			if (path.split('/').some((part) => ['', '.', '..'].includes(part)))
				throw new Error(`${path} is not a path inside ${id}`);
			const bytes = await get(base, `${id}/${path}`);
			if (!bytes || sha256(bytes) !== hash)
				throw new Error(`the live copy of ${id}/${path} is missing or changed`);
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
