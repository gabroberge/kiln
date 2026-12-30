<!-- GENERATED CODE - DO NOT MODIFY -->

# Loan

A book lent to a reader until a due date.

Defined in `resources/loan.yaml`.

## Fields

| Field | Type | Required | Rules |
| --- | --- | --- | --- |
| `borrower` | string | yes | not blank |
| `dueOn` | datetime | yes |  |
| `renewals` | integer | no | at least 0, at most 2 |
| `returned` | boolean | no |  |

## References

- `book`: [Book](./book.md), required
