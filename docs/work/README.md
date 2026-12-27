# Work items

Every user request is one file, `docs/work/<id>.md`, approved or not. It records scope and milestones; live progress
(claims, blocks, receipts and acceptance) stays in the Coordination Kit store. These files follow the
[Coordination Kit work-file reference](https://github.com/andornaut/coordination-kit/blob/main/docs/reference/work-files.md).

The [summaries](../summaries/README.md) replace the oldest closed work files. Read them first. A work
file that closed later wins over a summary, and one that is not closed is planned work. Whoever
changes a rule updates its summary.

## Work-file format

| Front matter | Content                                                                                                                 |
| ------------ | ----------------------------------------------------------------------------------------------------------------------- |
| `id`         | `ak-` and a zero-padded sequence (`ak-0001`), allocated in chronological order.                                         |
| `title`      | A short imperative title.                                                                                               |
| `status`     | `proposed` until the user approves, `approved`, `done`, `declined` when the user declines, `cancelled` or `superseded`. |
| `approved`   | A short approval or request reference, such as `user, 2026-11-18`.                                                      |
| `related`    | A list of related work IDs.                                                                                             |
| `supersedes` | The ID of the item this one replaces; omitted otherwise.                                                                |
| `role`       | Optional. The owning role, `art-kit`.                                                                                   |

The sections are Scope, Criteria, Decisions and Outcome, with Verification before Outcome when the
item plans its checks. Decisions and Outcome state what was decided or delivered, and why, in a
line or two each.

- Only `main` edits approved scope. Approval commits the work-file stub on `main`, and that commit
  allocates the ID.
- Workers edit only their own work file and the design prose that ships with their feature.
  Integration sets `status: done` in the commit that lands the item. Published releases and
  consumer adoption each require their own evidence.
- Work files are public: no session IDs, hostnames, local home-directory paths or quoted
  conversation, only short approval references.
- Backfilled items with no recorded approval are labelled `inferred`, when the release shows the
  approval, or `unrecorded`.
- For the CI rules that apply to changes under `docs/`, see [Runtime and checks](../guides/development.md#runtime-and-checks) and [ak-0041 (Checks and packaging)](../summaries/checks-and-packaging.md).
- Design summaries and work files are not part of the release tarball.
