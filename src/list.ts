// Reads the list: one file per corpus, at corpora/<owner>/<repo>.json. That path is the corpus's address on the site.
import { readFile, readdir } from 'node:fs/promises';
import { join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Ajv2020, type ValidateFunction } from 'ajv/dist/2020.js';
import type { Entry, Index } from './types.ts';

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const ajv = new Ajv2020({ allErrors: true });
const load = async <T>(name: string) =>
	ajv.compile<T>(JSON.parse(await readFile(here(`../schema/${name}`), 'utf8')));
const corpusSchema = await load<Omit<Entry, 'id'>>('corpus.schema.json');
const indexSchema = await load<Index>('index.schema.json');

const assertValid = <T>(
	validate: ValidateFunction<T>,
	value: unknown,
	what: string,
): T => {
	if (!validate(value))
		throw new Error(
			`${what} is not valid: ${ajv.errorsText(validate.errors, { dataVar: '' })}`,
		);
	return value;
};
export const validIndex = (index: unknown) =>
	assertValid(indexSchema, index, 'index.json');

/** `files` maps a path under corpora/ to its text. */
export function parseList(files: Record<string, string>): Entry[] {
	const repositories = new Map<string, string>();
	return Object.entries(files).map(([path, text]) => {
		const id = path.match(
			/^([a-z0-9][a-z0-9-]*\/[a-z0-9_-][a-z0-9._-]*)\.json$/,
		)?.[1];
		if (!id)
			throw new Error(
				`corpora/${path} has to be corpora/<owner>/<repo>.json, in lower case`,
			);
		// The site has a page of its own there.
		if (id.startsWith('about/'))
			throw new Error(`corpora/${path}: "about" cannot be an owner here`);
		let parsed: unknown;
		try {
			parsed = JSON.parse(text);
		} catch (error) {
			throw new Error(`corpora/${path} is not JSON`, { cause: error });
		}
		const entry = assertValid(corpusSchema, parsed, `corpora/${path}`);
		const repository = entry.repository.toLowerCase();
		if (repositories.has(repository))
			throw new Error(
				`corpora/${path} and corpora/${repositories.get(repository)} list the same repository`,
			);
		repositories.set(repository, path);
		return { id, ...entry };
	});
}

export async function readList(root = here('../corpora')) {
	const found = await readdir(root, { recursive: true, withFileTypes: true });
	const paths = found
		.filter((f) => !f.isDirectory())
		.map((f) => join(f.parentPath, f.name).slice(root.length + 1))
		.toSorted();
	const files: Record<string, string> = {};
	for (const path of paths)
		files[path.split(sep).join('/')] = await readFile(join(root, path), 'utf8');
	return parseList(files);
}
