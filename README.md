# J.A.R.V.I.S. Console

## Run on Replit

Import this repository into Replit and use the Run button. The checked-in
`.replit` configuration starts the Python server, exposes its web port, serves
the UI from `site/`, and proxies `/v1/*` to TryFlama. For a public deployment,
create a Replit Autoscale deployment using the configured deployment command.

Enter your API key in the UI. It is kept in browser storage and forwarded per
request; no provider API key is stored in this repository or on the server.
