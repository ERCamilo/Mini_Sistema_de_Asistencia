# Sequential integration
Land PR40 (backup restoration) first as 2.19.2. Prepare PR42 as its forward-only successor with grouped settings/reports as 2.19.3.
Keep backup review, pre-restore download, validation, persistence failure/retry and Comida preservation while retaining the grouped settings shell and report file flows.
Do not merge production. Verify the combined tree and installed upgrade using isolated synthetic state; preserve prior changelog entries.
