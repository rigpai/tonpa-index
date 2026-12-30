// Reads the list: one file per corpus, at corpora/<owner>/<repo>.json. That path is the corpus's address on the site.
import { readFile, readdir } from 'node:fs/promises';
import { join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv from 'ajv/dist/2020.js';

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const ajv = new Ajv({ allErrors: true });
const load = async (name) =>
	ajv.compile(JSON.parse(await readFile(here(`../schema/${name}`), 'utf8')));
const corpusSchema = await load('corpus.schema.json');
const indexSchema = await load('index.schema.json');

const assertValid = (validate, value, what) => {
	if (!validate(value))
		throw new Error(
			`${what} is not valid: ${ajv.errorsText(validate.errors, { dataVar: '' })}`,
		);
	return value;
};
export const validIndex = (index) =>
	assertValid(indexSchema, index, 'index.json');

/** `files` maps a path under corpora/ to its text. */
export function parseList(files) {
	const repositories = new Map();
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
		let entry;
		try {
			entry = JSON.parse(text);
		} catch (error) {
			throw new Error(`corpora/${path} is not JSON: ${error.message}`);
		}
		assertValid(corpusSchema, entry, `corpora/${path}`);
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
		.sort();
	const files = {};
	for (const path of paths)
		files[path.split(sep).join('/')] = await readFile(join(root, path), 'utf8');
	return parseList(files);
}
