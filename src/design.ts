// The look of the three pages this site writes itself. vendor/rigpai is an unmodified copy of part of a release of
// rigpai/design: its values, fonts and logo. src/site.css uses those values.
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sha256 } from './corpus.ts';

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const vendor = here('../vendor/rigpai/design');

/** The site's own files. An owner's name cannot start with `_`, so no corpus can be served here. */
export const ASSETS = '_assets';

const TOKENS = 'fonts colors typography spacing borders shadows motion semantic'
	.split(' ')
	.map((name) => join(vendor, 'tokens', `${name}.css`));

export const stylesheet = async () =>
	(
		await Promise.all(
			[...TOKENS, here('./site.css')].map((path) => readFile(path, 'utf8')),
		)
	).join('\n');

/** Writes them into `out`, and returns the stylesheet's address from the site's root. */
export async function writeDesign(out: string): Promise<string> {
	const to = join(out, ASSETS);
	await mkdir(to, { recursive: true });
	await cp(join(vendor, 'assets'), to, { recursive: true });
	// Beside the stylesheet, where fonts.css looks for them. Their licenses go with them.
	await cp(join(vendor, 'tokens/fonts'), join(to, 'fonts'), {
		recursive: true,
	});
	const css = await stylesheet();
	await writeFile(join(to, 'site.css'), css);
	// The CDN can answer with an old copy. A new address keeps new pages from using old styles.
	return `${ASSETS}/site.css?v=${sha256(css).slice(0, 8)}`;
}
