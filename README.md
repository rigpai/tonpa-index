# tonpa-index

A public index of yidam corpora, to be served at `tonpa.rigp.ai`. A **corpus** is a Git repository of linked notes, kept
with [yidam](https://github.com/goedelsoup/yidam).

> **Not live yet.** [Moving from the old site](#moving-from-the-old-site) says what is left.

**It is a list of addresses.** Each entry says where a corpus lives, what it is, and how to install it.

**It is not a registry.** It does not own names, accept uploads, store bundles for installing, choose versions, or promise
that a corpus is correct. `yidam` does not read it, and everything keeps working when it is down.

| Address | Serves |
| --- | --- |
| `/` | The list |
| `/index.json` | The list for programs. [`index.schema.json`](schema/index.schema.json) describes it |
| `/about/` | What this is, and how to add, correct or remove a corpus |
| `/<owner>/<repo>/` | A hosted corpus, as `yidam export --format web` writes it |
| `/<owner>/<repo>/node/<class>/<name>` | One note. Other corpora cite this address |

The `sha256` of a release in `index.json` is information. The `tonpa.lock` of the corpus that installs it decides.
`genesis_hash` is the only field that identifies a corpus when its name changes.

## Adding a corpus

Its owner opens the pull request, or approves it there. In the corpus:

1. Make the repository public, with a license file.
2. Commit `.yidam/publishable`, saying who may read the corpus and why that is acceptable.
3. If this index will host it, set its address in `.yidam/config.toml`, above the first section header, in lower case:

   ```toml
   public_base = "https://tonpa.rigp.ai/<owner>/<repo>"
   ```

Then add `corpora/<owner>/<repo>.json` here, also in lower case:

```json
{
	"repository": "owner/repo",
	"title": "A short name",
	"description": "One line on what it is about.",
	"license": "MIT"
}
```

`license` is an SPDX identifier. An optional `license_note` says what the license does not cover.

**Hosted or only listed:** this index hosts pages only for the owners in [`config.json`](config.json), because hosting
brings responsibility for the license and for any personal information. Others are listed with a link to their own site.

| Check | Hosted | Only listed |
| --- | --- | --- |
| The repository is public, and still has this name | Yes | Yes |
| `.yidam/publishable` gives a reason | Yes | Yes |
| It has a license file | Yes | Yes |
| `yidam graph-check` passes, and the export succeeds | Yes | Yes |
| It has no symbolic links in `.yidam` | Yes | Yes |
| It began with the same commit as the corpus listed before | Yes | Yes |
| `public_base` | Its address here | Its own site or unset, and not an address here |

A release is listed when its `bundle.yiz` matches the `bundle.yiz.sha256` beside it, was not built from uncommitted edits,
and passes the last two checks. Otherwise it is left out and reported, and the corpus stays.

**If the repository is renamed or moves**, the run turns red. Change `repository`, and leave the file where it is. The
address stays the same, so links to it keep working.

## Correcting or removing a corpus

[Open an issue](https://github.com/rigpai/tonpa-index/issues), whether or not the corpus is yours. If the reason is
private, leave it out and ask to be contacted.

Deleting its file removes its pages on the next run. **Copies that people have already downloaded cannot be recalled.**

Deleting the file is the only way to take pages down. A corpus that becomes private, or drops `.yidam/publishable`, keeps
its last good copy and turns the run red until someone decides.

## How it is built

[`publish.yaml`](.github/workflows/publish.yaml) runs daily, by hand, and on every change to `main`. For each corpus:

- **Unchanged:** when its commit and the yidam version are the same, its pages are copied from the live site. Each file is
  checked against the hashes in the corpus's `files.json`.
- **Changed:** it is cloned without credentials, checked and exported.
- **Failed:** its last good copy is taken from the live site in the same way. The others are still built and deployed, and
  the run turns red and says why.

If the live site cannot be read, the build stops and nothing is deployed, because GitHub Pages replaces the whole site each
time. GitHub's CDN can answer with a copy up to ten minutes old. The build notices when that matters: it builds the corpus
again, or stops when it cannot. Run it again ten minutes later. Pull requests test and build everything, and never deploy.

GitHub turns off the daily run after 60 days without activity in the repository. To turn it on again, open the Publish
workflow under Actions and choose **Enable workflow**.

### Working on it

```sh
mise trust && mise install
mise run check   # typecheck, lint and test
mise run build   # the whole site, into out/
```

The code is TypeScript, which Node runs as it is, so there is no build step for it. Oxlint lints it, Biome formats it and
Vitest runs the tests. `npm run format` formats it.

To move to a newer yidam, change its version in `mise.toml`, then run
`mise lock --platform linux-x64,linux-arm64,macos-arm64`, which records the hashes.

## Moving from the old site

The index at `tonpa.goedelsoup.io` moves here in this order, because the old build refuses klik-klak as soon as its address
changes. Each step changes something live, so ask the owner before each one.

- [ ] **1. Deploy a rehearsal** at `https://rigpai.github.io/tonpa-index`. Set the Pages source to GitHub Actions and the
      repository variable `TONPA_DEPLOY` to `true`, then run Publish. While `config.json` has `rehearsal`, the build puts
      the new `public_base` into its own copy of klik-klak, and the pages say they are a test. Waits for: the first pull
      request here.
- [ ] **2. Turn off the old daily workflow**, "Publish corpora" in `goedelsoup/goedelsoup.io`. Its pages stay up. Waits
      for: 1.
- [ ] **3. Change `public_base` in klik-klak**, and the old address in its `.yidam/publishable`. Waits for: 2.
- [ ] **4. Go live.** Set the custom domain in Pages first, then add the `tonpa.rigp.ai` record in
      `rigpai/infrastructure` at once. When `https://tonpa.rigp.ai` answers, remove `rehearsal` from `config.json`, which
      runs Publish. Waits for: 3, and 2 January 2027, until when some resolvers may use the old zone of `rigp.ai`.
- [ ] **5. Check** the home page, the klik-klak page, a note's address with and without the final slash, a missing page and
      `index.json`. Waits for: 4.
- [ ] **6. Redirect the old addresses** permanently, each to the same page on the new host, in `goedelsoup.io/infra`. The
      old host stays for this. Waits for: 5.
- [ ] **7. Tag klik-klak's first release.** Check that `yidam tonpa add goedelsoup/klik-klak` works from an empty corpus,
      and that the lock records the new address. Waits for: 5.
- [ ] **8. Remove the old build code** from `goedelsoup.io`. Waits for: 6.

## Unfinished

- **The design.** The site uses a small plain stylesheet, [`src/site.css`](src/site.css). When `rigpai/design` has a
  release, replace it with a pinned copy of the `rigpai` bundle.
- **The ruleset** that requires the `Test` and `Build` checks, in `rigpai/infrastructure`.

## License

The code is under the [MIT License](LICENSE). The entries in `corpora/` and the published `index.json` are under
[CC0 1.0](LICENSE-LIST). Each corpus has its own license.
