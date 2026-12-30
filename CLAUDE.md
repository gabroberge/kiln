### Releases

A manual release goes through `bun run release:packages`, which versions, packs, pushes, publishes to npm and creates the GitHub releases. Running it is the release itself: run it only when asked to release. To resume a release that failed, run it again. `bun run release:pack` alone prepares the tarballs without publishing. Never publish with `bun publish` in a package directory.
