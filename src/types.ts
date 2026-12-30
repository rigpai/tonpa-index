// The shapes that schema/ checks when they are read or written.

/** One file of the list. `id` is its path under corpora/, without the ending. */
export interface Entry {
	id: string;
	/** `owner/repo` on GitHub. */
	repository: string;
	title: string;
	description: string;
	license: string;
	license_note?: string;
}

/** What is read from the corpus itself. */
export interface Facts {
	hosted: boolean;
	address: string | null;
	notes: number;
	commit: string;
	committed_at: string;
	yidam: string;
	genesis_hash: string;
	/** The hash of its files.json, when it is hosted. */
	files_sha256: string | null;
}

export interface Release {
	tag: string;
	bundle: string;
	sha256: string;
}

/** One corpus in index.json. Here `repository` is a full address. */
export interface Corpus extends Entry, Facts {
	release: Release | null;
}

export interface Index {
	format_version: 1;
	license: 'CC0-1.0';
	rehearsal?: true;
	corpora: Corpus[];
}

/** config.json. */
export interface Config {
	address: string;
	/** Where the test copy is served. Without it, the build is the real one. */
	rehearsal?: string;
	hosted_owners: string[];
}

/** Where repositories, and their pages and releases, are read from. Tests change these. */
export interface Source {
	git: string;
	web: string;
}

/** What a bundle has to say to be listed. See `refusal`. */
export interface Expected {
	address?: string | undefined;
	site: string;
	genesis?: string | undefined;
}
