// Use the parent palette and fonts with tonpa’s type, spacing and artwork from rigpai/design.
import { readFileSync } from 'node:fs';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sha256 } from './corpus.ts';

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const vendor = here('../vendor/rigpai/design');
const tonpa = here('../vendor/tonpa');
export const artworkVersion = encodeURIComponent(
	readFileSync(join(tonpa, 'VERSION'), 'utf8').trim(),
);

/** The site's own files. An owner's name cannot start with `_`, so no corpus can be served here. */
export const ASSETS = '_assets';

const search = readFileSync(here('./search.js'));
const digest = sha256(search);
export const searchIntegrity = `sha256-${Buffer.from(digest, 'hex').toString('base64')}`;
export const searchPath = `${ASSETS}/search.js?v=${digest.slice(0, 8)}`;

const TOKENS = [
	join(vendor, 'tokens/fonts.css'),
	join(vendor, 'tokens/colors.css'),
	join(tonpa, 'design/tokens/typography.css'),
	join(tonpa, 'design/tokens/spacing.css'),
	join(vendor, 'tokens/borders.css'),
	join(vendor, 'tokens/shadows.css'),
	join(vendor, 'tokens/motion.css'),
	join(vendor, 'tokens/semantic.css'),
];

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
	await cp(join(tonpa, 'design/assets'), to, { recursive: true });
	// Beside the stylesheet, where fonts.css looks for them. Their licenses go with them.
	await cp(join(vendor, 'tokens/fonts'), join(to, 'fonts'), {
		recursive: true,
	});
	await writeFile(join(to, 'search.js'), search);
	const css = await stylesheet();
	await writeFile(join(to, 'site.css'), css);
	// The CDN can answer with an old copy. A new address keeps new pages from using old styles.
	return `${ASSETS}/site.css?v=${sha256(css).slice(0, 8)}`;
}
