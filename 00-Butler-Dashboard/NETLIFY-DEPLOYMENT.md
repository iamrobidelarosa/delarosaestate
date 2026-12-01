# Netlify RSVP deployment

The repository-root `netlify.toml` builds only the Jewel Mae invitation. The
build script publishes the invitation as both `index.html` and
`jewel-mae-eighteen.html`, along with its `jewel-mae-asset` photo folder;
other dashboard files are not included in the published site.

In Netlify site settings, add `JM18_GOOGLE_SCRIPT_URL` with the deployed Apps
Script Web App URL ending in `/exec`. Keep the URL out of the repository.

In the Apps Script project's Script Properties, set `RSVP_SPREADSHEET_ID` to
the spreadsheet ID; do not commit that ID. The Web App must run as the sheet
owner and allow anonymous submissions. Guests submit through the Netlify
Function at `/api/rsvp`, not directly to the spreadsheet.

The Netlify function sends the RSVP fields as form-encoded data, and the Apps
Script handler accepts both those parsed parameters and JSON request bodies.
It accepts the current RSVP fields without a swimming selection and preserves
existing `RSVP Details` sheets that still have the old `After Party Swimming`
column. Existing `RSVP Summary` sheets may retain a `Swimming Guest Count`
metric and text-formatted counts; the handler updates current RSVP totals
while preserving the retired swimming total. After changing the handler,
update the existing Apps Script deployment to a new version. If you create a
new deployment instead, update `JM18_GOOGLE_SCRIPT_URL` in Netlify to its
`/exec` URL and redeploy the site.

The Netlify function treats the Apps Script JSON `status` as the submission
acknowledgment; it does not reject a confirmed RSVP solely because Google
returned a non-2xx HTTP status.

If Apps Script returns an error, its response includes a fixed operation-stage
code, which Netlify records with the HTTP and application statuses. These
diagnostics do not include RSVP names or guest details.
