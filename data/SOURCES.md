
## Data agent 1: Geography, Science/Nature, History (Dec 2026 expansion)

Files: countries.json, us_states.json, elements.json, presidents.json, rivers.json, oceans_seas.json,
national_parks.json, cats_geo_*.json, cats_sci_*.json, cats_hist_*.json (nature.json, cats_world.json,
capitals_us.json unchanged in this pass).

Sources pulled and used:
- mledoze/countries (github.com/mledoze/countries, ODbL): official names, altSpellings and native
  common names used to add country aliases (e.g. Deutschland, Nippon, Suomi, Hellas, Cabo Verde) and
  extra capital spellings. Filtered by hand to drop collisions and odd forms.
- pycountry 26.2.16 (PyPI, LGPL; ISO 3166-2 subdivision data): checked names and completeness of
  Canadian provinces, Mexican states, Indian states and UTs, Japanese prefectures, Chinese provinces,
  Brazilian states, German states, Italian regions, Spanish autonomous communities, French regions.
- datasets/world-cities (github.com/datasets/world-cities, GeoNames-derived, CC BY): spelling and
  existence checks for city and town lists (country, continent and US state city prompts).
- dariusk/corpora (github.com/dariusk/corpora, CC0): cross-checked horse breeds, Roman deities,
  monsters, winds, art isms, rivers.
- Everything else (ordering by how often a US high school or college student would say it, aliases,
  and most deep-cut tails) was written from general knowledge and checked against the above where
  possible. Time-sensitive facts were kept conservative: e.g. Bulgaria in the euro list (joined
  2026-01-01), Hurricane Melissa (2025) left out of retired names until retirement is confirmed,
  Jamaica left out of current monarchies, Wikipedia/Wikidata were not reachable from this sandbox.
- Element symbols added as aliases (Fe, Au, W ...). US state postal codes added as aliases.

## Data agent 2: Pop culture, entertainment, sports, food, life, brands, tech (Dec 2026 expansion)

Files: culture.json, cats_life.json, cats_music_net.json, cats_screen.json (small fixes and appended
answers only, main names kept so stored Supabase keys do not change), plus new files
cats_pop_music.json, cats_pop_screen.json, cats_pop_games.json, cats_pop_books.json,
cats_sport_people.json, cats_sport_misc.json, cats_food_dishes.json, cats_food_more.json,
cats_misc_life.json, cats_misc_emoji.json, cats_misc_biz.json.

Sources pulled and used (everything was reachable through GitHub raw or the npm registry;
Wikipedia, Wikidata, PokeAPI and TheSportsDB were blocked from this sandbox):
- npm package `pokemon` (sindresorhus/pokemon, MIT): national Pokedex order (1 to 1025) used to split
  the existing popularity-ordered Pokemon list into Generation 1 to 9 prompts.
- github/gemoji (db/emoji.json, MIT): official Unicode emoji names and GitHub short-code aliases for
  "Name an emoji" (flags, skin tones and family/keycap sequences left out; a hand-ordered head of the
  emoji people actually name, like skull, fire, crying laughing).
- datasets/s-and-p-500-companies (constituents.csv, ODC-PDDL): company names and tickers (3+ letters)
  for "Name a company in the S&P 500"; well-known consumer brands ordered first by hand.
- Hipo/university-domains-list (MIT): about 1,900 more US colleges appended to the end of
  life_us_college, plus about 140 official long names added as aliases to schools already listed.
- fivethirtyeight/data college-majors/majors-list.csv (CC BY 4.0): about 110 extra majors appended to
  life_college_major.
- fivethirtyeight/data nba-raptor/historical_RAPTOR_by_player.csv (CC BY 4.0): spelling check for every
  NBA player name from 1977 to 2022 (older and newer players checked by hand).
- f1db/f1db (src/data/drivers, src/data/constructors, CC BY 4.0): every F1 driver and constructor
  name checked against this database.
- openfootball/football.json (CC0): Premier League club names cross-check.
- dariusk/corpora (CC0): apple cultivars (multi-word names), sausages, hot peppers, League of Legends
  champions (newer champions added by hand), NBA MVP list (used only as a checklist; it had typos).
- Everything else (song, album and character lists, popularity order, aliases, deep-cut tails) was
  written from general knowledge. Rules followed: ordered by how often a US high school or college
  student would say it; anything not certain was left out; no em or en dashes; profane titles either
  skipped or stored with a censored main name and the real spelling only as an alias; no slurs (for
  example the former Washington NFL name is not listed). Time-sensitive lists (MCU, conferences, MLS,
  WNBA, S&P 500, F1 grid, recent albums) reflect what was known as of late 2026.
