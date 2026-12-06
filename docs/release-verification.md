# Local release checks

| Control | Start and completion | Recovery and repeated use |
| --- | --- | --- |
| Import posts / Choose CSV | Opens the native picker. A valid file shows row counts and issues. | Cancel keeps the previous preview. Unsupported, rejected and empty files explain how to choose another file. |
| Preview example | Validates a configured local example CSV. | A load error stays in the dialog. Preview can be repeated. |
| Score valid rows | Shows completed counts across 250-post chunks and confirms the returned checkpoint. | Scoring failures name the affected batch and preserve the original CSV for a retry. Partial scores never enter the inbox. |
| Add to inbox | Commits completed scores in an IndexedDB transaction and returns to the queue. | Existing IDs retain existing reviews. If the transaction fails, the staged batch remains available. |
| Search, filter, sort and page | Applies filters, preserves them in the local URL and keeps large render windows bounded. | Clear filters restores the queue. On large pages, scroll or use Arrow Up and Arrow Down to navigate. |
| Review / Add note / open a post | Opens the original text and review actions. Add note focuses the note. | Missing IDs return to the inbox. Close restores queue focus. |
| Status and note | Saves a disposition and autosaves notes. Saved time is displayed for a note saved in the current view. | Retry stays visible after a failed status save. A failed note remains in the editor and can be retried. |
| Show more | Expands a clipped post in place. In a large virtual window it opens the full inspector to preserve scroll positions. | Show less or Close returns to the prior view. |
| More / Copy post ID / Open source URL | Copies the ID or opens an available HTTP(S) source in a separate tab. | The inspector exposes the post ID if clipboard access fails. Source actions are omitted for missing or unsupported URLs. |
| Compare | Preselects a post or accepts two saved posts or a written draft. | Empty and cross-checkpoint states explain what evidence is available. Remove pin and Close restore a usable view. |
| Export | Offers both scopes and downloads the deterministic CSV with a count and filename. | The form explains unavailable scopes. A failed download can be retried. |
| Theme, density, rail and filters | Changes the view. Theme and density persist in this profile. | Unavailable preference storage leaves the current page usable. Dialogs close with Escape. |
| Benchmark and Limitations | Opens separately labelled model evidence and scope. | Missing evaluation is disclosed. Both views have close actions and a route back to the inbox. |
| Reset local review data | Names the inbox, notes and pin in the confirmation. | Cancel preserves data. Confirm clears the current local browser's saved review state. |

The Chromium suite verifies the principal journeys, including picker, invalid file, deliberate scoring failure and retry, copying an ID, review and note reloads, checkpoint separation, deterministic Unicode CSV and virtual rendering above 1,000 rows. Workbook software and physical-device screen-reader testing are separate from these browser checks.

## Spreadsheet import

A synthetic CSV produced by the app exporter was converted to a native Google Sheet. Cell inspection confirmed all 16 columns, the checkpoint ID, ISO timestamp text, numeric scores, accents, emoji, embedded quotes and a multiline note. The formula-like author `=1+1` was stored as text. Default conversion changed post ID `00042` to numeric `42`. Use File → Import with conversion to numbers, dates and formulas disabled when exact identifiers matter. Class scores then also import as text.

Microsoft Excel desktop is unavailable on the verification machine. Its CSV workflow remains unverified. The export dialog describes how to import IDs as text in both applications.

The typed XLSX option was converted to a native Google Sheet using a synthetic verification row. The imported ID `00042` remained text, the formula-like author remained literal text, and class scores remained numeric. The conversion also preserved the Unicode text and multiline note. Native Excel execution remains open.

The 5,000-row import and reload now runs in both Chromium modes. Browser automation uses test-only posts. The application starts empty unless a local preview CSV is configured.

The browser regression checks confirm that an imported row survives reload even if its ID and source label match the original examples. The export check changes the scope immediately after clicking Download and verifies the file still uses the scope selected at click time.

The browser checks also verify that a delayed example download leaves a newer CSV selection in place, that the search term `priority` survives reload, and that the Benchmark links to the rendered model card.
