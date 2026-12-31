<!-- GENERATED CODE - DO NOT MODIFY -->

# Book

A title the library holds, in one format.

Defined in `resources/book.yaml`.

## Fields

| Field | Type | Required | Rules |
| --- | --- | --- | --- |
| `title` | string | yes | not blank, at most 200 characters |
| `isbn` | string | yes | an ISBN-13 |
| `format` | `hardcover`, `paperback`, `ebook` | no |  |
| `pages` | integer | yes | at least 1 |
| `publishedOn` | datetime, or null | no |  |

## References

- `author`: [Author](./author.md), required
