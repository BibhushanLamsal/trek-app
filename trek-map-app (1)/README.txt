TREK MAP (first version)

Put it online (HTTPS is required for GPS and offline use)
- GitHub Pages: upload everything in this folder to a public repository,
  then Settings > Pages > deploy from the main branch.
- Or any static host, such as Netlify.

On your phone, with internet
1. Open the link. Android: menu > Add to Home screen. iPhone: Safari > Share > Add to Home Screen.
2. Open it from the home screen icon (do the next steps there, not in the browser tab).
3. Load trail (a GPX file), then Download map. If it says files are missing, tap again.
4. Turn on airplane mode, close the app, reopen it and check the whole route.

Limits
- Tracking stops if the screen turns off or you switch apps. Keep it open and carry a power bank.
- The phone can delete saved web data; check the map opens offline on the morning you start.
- Not a replacement for a paper map, a guide or asking locals.

Credits: OpenFreeMap, OpenMapTiles, OpenStreetMap contributors, Mapzen/AWS Terrain Tiles, MapLibre.

Adding treks to the list
1. Put each GPX file in the treks folder, for example treks/poon-hill.gpx
2. List them in treks/list.json:
   [ {"name": "Poon Hill", "file": "poon-hill.gpx"} ]
3. In sw.js, raise the version number (trek-shell-v2 to v3) so phones get the change.
Routes taken from OpenStreetMap need the credit "OpenStreetMap contributors".
