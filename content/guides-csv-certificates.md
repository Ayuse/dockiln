Export a spreadsheet as UTF-8 CSV. Use one row per recipient and format the completion date as text so spreadsheet locale settings do not change it.

```csv
name,course,date
Morgan Lee,Document design,2026-07-18
"Ellis, Taylor",Print production,2026-07-19
```

Publish the Certificate starter. Set its ID in `CERTIFICATE_TEMPLATE_ID`, set `DOCKILN_API_KEY`, and set `DOCKILN_URL` to your instance. Download [certificates.py](/examples/certificates.py) and run it in an empty output directory.

```sh
python3 certificates.py recipients.csv
```

The standard-library script maps the name to the recipient and the course and date to a table row. It waits for each PDF before starting another. Each submitted row consumes one generation. After a failure, remove completed rows before retrying and use a fresh output directory.
