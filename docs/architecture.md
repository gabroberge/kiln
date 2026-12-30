# Architecture

## The division of work

The core owns mechanisms: reading and validating resources, running plugins, planning, reconciling with the working tree, writing safely, and keeping track of what was accepted. Plugins own meaning: which keys a resource may have beyond the core vocabulary, what is generated from them, and where it goes.

The core vocabulary is small on purpose (`entity`, `identity`, `fields`, `enums`, `generate`). A relationship between two resources, a table name or a route are not in it: a plugin that needs one declares it as a schema extension.

## A generation, step by step

```
resource files ──► validate ──► derive ──► emit ──► desired state
                                                        │
                                  working tree ──► reconcile ──► changes
```

1. **Discover.** Every `.yaml` or `.yml` file directly in the schemas directory is read and checked against the core vocabulary, then normalized into a frozen resource. Two files declaring the same entity are an error.
2. **Register.** Each plugin registers what it contributes: schema extensions, concerns and capabilities, constraints, derivations, templates, generation units and owned roots. Everything is frozen once the last plugin has registered. A required concern or capability that nobody provides fails here.
3. **Validate.** Every resource is checked against every schema extension, every semantic constraint and every plugin validator. All problems of all resources are reported together. Once each resource is valid on its own, the checks plugins registered across resources run on the whole set, which is how a reference to a missing resource is refused. Nothing is derived or emitted while one resource is invalid.
4. **Derive.** Derivations compute values per resource, dependencies first. They see the whole resource set.
5. **Emit.** Generation units return files in memory. A resource-scoped unit runs once per resource, a generation-scoped unit once for the whole set. Units never touch the filesystem.
6. **Admit.** The emitted set becomes the desired state only if every file carries the ownership marker, stays inside the repository and inside an owned root, and no two units produced the same path.

Units run in id order and resources in entity order, whatever the registration or discovery order.

## Three states

Kiln keeps three things apart:

| State             | What it is                                            | Where it lives          |
| ----------------- | ----------------------------------------------------- | ----------------------- |
| **Desired state** | What the resources and plugins ask for now            | In memory, recomputable |
| **Workspace**     | The files actually on disk                            | The working tree        |
| **Sealed state**  | What was last accepted: paths, checksums, owned roots | `kiln.lock`, committed  |

`generate` moves the workspace towards the desired state. `seal` records the workspace as accepted. `check` compares all three.

The sealed checksums are those of the bytes on disk, not of what was emitted. A formatter may therefore run between `generate` and `seal`; what gets sealed is what will be committed. `generate` compares the files with what plugins emit, though: after a formatter changed them, the next `generate` writes the emitted form back, and the formatter and `seal` have to run again. Emitting files the formatter leaves alone, or excluding generated files from it, avoids the round trip.

## Reconciliation

Reconciliation compares the desired state with the workspace and yields one change per path: `create`, `update`, `unchanged` or `delete`. `kiln diff` and `kiln generate` run the same reconciliation; `diff` stops before applying it. A preview can therefore not disagree with what `generate` does.

A delete is planned only for a file Kiln has on record: an artifact listed in `kiln.lock` or in the receipt of the last generation, that is no longer desired and still carries the marker. Files are therefore still cleaned up after a plugin moves its output elsewhere, and a marked file Kiln did not generate is never deleted. Such a file under an owned root is reported instead: `check` lists it as `leftover-file` and `seal` refuses to run until it is moved or removed. An owned root should hold generated files only.

Deletions are applied first, and the directories they leave empty are removed, up to the owned root. A generated path can therefore turn from a file into a directory, or the reverse, as long as what stands in the way is made of recorded artifacts only.

Everything is decided before anything is written: if one path cannot be reconciled, no file is touched.

## Ownership

Kiln writes to a path only when both hold:

- the path is under an **owned root**, a directory or file a plugin declared with `registry.ownedRoot`
- the path does not exist yet, or is a regular file carrying the **ownership marker**, a line reading `GENERATED CODE - DO NOT MODIFY`, alone or inside comment delimiters

A file without the marker is never overwritten or deleted, even inside an owned root: generation fails with `"<path>" exists and was not generated by Kiln` when it is in the way, and a recorded artifact that lost its marker is left where it is. `.kiln` and `kiln.lock` cannot be owned roots. Plugins put the marker in the files they emit; a file emitted without it is refused.

## Filesystem safety

- Paths are confined to the repository root. A path that leaves it, or an absolute path outside it, is refused.
- A symbolic link anywhere on the way to a destination is refused, so that a link cannot redirect a write or a delete outside the tree. Paths are inspected right before they are used; Kiln does not defend against another process replacing them in between.
- A desired set in which two paths differ only by case, or in which one path is a directory of another, is refused.
- Files are written to a temporary file in the destination directory and renamed over the destination, so a reader never sees a partial file. The contents are flushed to disk before the rename, and a file that is replaced keeps its permissions.

## Interrupted generations

Before its first write, `generate` records a receipt in `.kiln/pending.json` with the phase `applying`. After its last write, it rewrites it as `applied`. The receipt names the intent it was applied for. While `applying`, it also keeps the files that were on record before, so that a rerun still knows what it had yet to delete.

`seal` refuses to run on an `applying` receipt: the tree may be half-written, and sealing it would record that as accepted. To seal an intent that differs from the sealed one, `seal` requires an `applied` receipt for exactly that intent. A receipt for another intent refuses the seal even when the sealed intent is the current one, because the tree was generated for something else since. Running `generate` again is the way out.

## Generation identity

The **fingerprint** identifies an intent. It is the SHA-256 of a canonical JSON document made of:

- the generation ABI version of the core
- each plugin's name and declared `generationIdentity`, in composition order
- the parsed content of each resource file, in the key order of the file, and its path
- the checksum of each template source
- the ids of the registered units, derivations and schema extensions
- the source root
- the path and the checksum of the emitted contents of each desired file, and the owned roots

`kiln.lock` records it, and `check` reports `intent-changed` when the current one differs. Because it covers what is emitted, `seal` and `check` notice any change in the output, whatever caused it.

Kiln does not look at plugin code. A plugin states its own generation semantics in `generationIdentity` and must change it whenever it would generate something different from the same input. The cache relies on it.

## Cache

`generate` and `diff` cache the desired state under `.kiln/cache/`, keyed by the inputs of the generation (the fingerprint without the outputs). On a hit, plugins are still registered and the resources are still validated, but derivation and emission are skipped. A cached state is used only if its owned roots are the ones the plugins declare now.

The cache never decides what is accepted: `seal` and `check` always plan from scratch, and `seal` refuses a generation whose files are not the ones a fresh plan emits. A cache entry is validated when read, and an unreadable one is ignored. Deleting `.kiln/cache/` is always safe. Entries are not pruned.

## Determinism

The same resources, plugins and templates produce the same files and the same fingerprint, on any machine:

- ordering never depends on discovery or registration order, except for plugin composition order, which is part of the identity
- text is ordered by code unit, not by locale
- serialized documents (`kiln.lock`, the receipt, cache entries) have sorted keys
- nothing Kiln hands to a plugin depends on the clock or the environment, except `repoRoot`, an absolute path that is never meant to be written into a file; `srcRoot` is relative to the repository root. A plugin that embeds `repoRoot`, or reads the clock or the environment on its own, breaks this guarantee

## Known limits

- When a plugin's code changes without a new `generationIdentity`, `generate` keeps serving the cached result. `seal` then refuses it; change the identity or delete `.kiln/cache/`.
- Kiln is developed and tested on Linux. On a case-insensitive filesystem, a generated file whose path changes only by case is rewritten in place and never deleted, but may keep its previous name on disk; `check` then reports it as a leftover, to rename by hand.
- Marked files left under a directory that was never recorded as an owned root are not found.
- The plugin API may still change.
