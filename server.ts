import { WebSocketServer, WebSocket } from "ws";
import { v4 as uuidv4 } from "uuid";
import fs from "fs";
import path from "path";
const PORT = 8080;

// Broadcast helper
function broadcast(data: any) {
  const message = JSON.stringify(data);
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(message);
    }
  }
}

interface Zone {
  zoneId: string;
  zoneName: string;
  rideCapacity: Number;
  guestCount: Number;
  queueCapacity: Number;
  isRunning: boolean;
}

interface Guest {
  id: string;
  timeToFrustration: Number;
  zoneId: string;
}

// Create WebSocket server
const wss = new WebSocketServer({ port: PORT });
const guests = new Map<string, Guest>();
const zones = new Map<string, Zone>();

//Use fs to get the zone path and read/parse the json data into an array
const zonesPath = path.join(__dirname, "zones.json");
const zonesData = fs.readFileSync(zonesPath, "utf-8");
const zonesArray: Zone[] = JSON.parse(zonesData);

//set zones
for (const zone of zonesArray) {
  zones.set(zone.zoneName, zone);
}

function getRandomZone(zones: Map<string, Zone>): string {
  const zoneArray = Array.from(zones.values());
  const randomIndex = Math.floor(Math.random() * zoneArray.length);
  return zoneArray[randomIndex].zoneId;
}

setInterval(() => {
  const uuid = uuidv4();
  const newGuest: Guest = {
    id: uuid,
    timeToFrustration: Math.floor(Math.random() * (80 - 41)) + 40,
    zoneId: getRandomZone(zones),
  };
  guests.set(uuid, newGuest);

  broadcast({
    eventType: "newGuest",
    eventTimestamp: String(new Date()),
    source: "TS_WSS",
    data: newGuest,
  });
}, 1000);

wss.on("connection", (ws: WebSocket) => {
  console.log("Client connected");

  ws.on("message", (message: string) => {
    console.log(`Received: ${message}`);
    ws.send(`Hello! You said: ${message}`);
  });

  ws.on("close", () => {
    console.log("❌ Client disconnected");
  });

  ws.send("✅ Connected to WebSocket server");
});

console.log(`WebSocket server running at ws://localhost:${PORT}`);
