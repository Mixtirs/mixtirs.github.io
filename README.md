# Nawaf Alsarraf: personal website

My portfolio and a daily Morning Briefing, with painted mountain scenes inspired by Caspar David Friedrich.

## Features
- Projects, experience, achievements, skills and a learning log
- Day and night versions of every scene, with moving fog
- A Datsun 240Z that drives the ridge as you scroll (try changing direction quickly)
- Morning Briefing: five topics a day, with an archive of past days
- Glossary (G): the terms the briefing explains, with search
- Terminal (T), Sudoku (S) and other keyboard shortcuts (?)

## Run locally
```
python3 -m http.server 8000
```
Then open http://localhost:8000.

## Files
- `index.html`: page content and briefing code
- `css/`, `js/`: styles, scroll car, terminal, Sudoku
- `img/`: painted scenes and car renders
- `data/`: daily briefings and glossary, updated every morning
