# Nico and the Cozy Winter

A small, playable Three.js winter-yard game for the browser. Help Nico through five cozy winter days in a snowy nighttime clearing, with pixel-styled scenery, animated characters, falling snow, warm cabin lights, and ambient audio.

## How to play

- Move around the yard with **WASD** or the **arrow keys**.
- Press **E** near an object to interact. Gather firewood, visit the rabbit, prepare soup, tend the fireplace, and complete the day's other chores as they unlock.
- Fishing is available at the pond. It is optional on most days and becomes a chore on the day it appears in the task list. Watch for a bite and press **E** at the right time to reel in.
- Keep Nico warm near the soup or fireplace. If he gets too cold, press **R** to restart the day.
- Use the fullscreen button in the top bar, or press **F11** in your browser.

The chores change as the days progress. The HUD shows the current day and time, Nico's cold level, the active chores, and collected wood and fish.

## Run locally

Install [Node.js](https://nodejs.org/) if needed, then run this from the project folder:

```sh
node serve.mjs
```

Open <http://127.0.0.1:4173> in a browser. Three.js is loaded from jsDelivr, so the browser needs an internet connection.
