# Data behind the rankings

`tools/build-holdings.mjs` reads these two files and writes `src/holdings.js`.

- `MCS2026_Commodities_Data.csv`: U.S. Geological Survey, [Mineral Commodity Summaries 2026](https://doi.org/10.5066/P1WKQ63T), as published. Public domain. Encoded in windows-1252.
- `FAOSTAT_Production_2024.csv`: FAO, [FAOSTAT, Crops and livestock products](https://www.fao.org/faostat/en/#data/QCL), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). An extract of the "All Data Normalized" bulk download: only the rows for production in 2024, with their values unchanged.
