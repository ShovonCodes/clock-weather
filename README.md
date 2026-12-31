# Weather

The weather and air quality for the city of your time zone: temperature, sky, high and low, chance of rain, humidity and AQI.

## Set up

The panel reads [Open-Meteo](https://open-meteo.com) through [open-meteo-mcp](https://github.com/cmer81/open-meteo-mcp), which you connect once.
It is free, needs no key, and needs Node.js 22 or later on your computer.

1. In Infinitary, open Settings, then Integrations, and add an MCP server.
2. Name it `open-meteo`, exactly as written, since the panel looks for that name.
3. In Runs, enter `npx -y -p open-meteo-mcp-server open-meteo-mcp-server`.
4. Press Connect, then choose Always allow on each card the panel raises: one finds your city, one reads the weather and one reads the air quality.
   They come up to a minute apart.
   Only this time runs a read once without showing it in the panel, so the panel asks again.

The weather is read every 15 minutes while the panel is running.
