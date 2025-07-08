import { WebSocketServer, WebSocket } from "ws";

import fs from "fs";
import path from "path";
import { Guest, Zone, Message } from "./schema";
import { addGuest } from "./utils";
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
let balance = 100;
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
  zones.set(zone.zoneId, zone);
}
//Add guest every second
setInterval(() => {
  const zoneId = addGuest(zones, guests);
  if (zoneId == "Full") {
    broadcast({
      eventType: "zoneStatus",
      eventTimestamp: String(new Date()),
      source: "TS_WSS",
      data: "All zones full",
    });
  } else {
    broadcast({
      eventType: "zoneStatus",
      eventTimestamp: String(new Date()),
      source: "TS_WSS",
      data: { zoneId: zoneId, queueCount: zones.get(zoneId)?.queueCount },
    });
  }

  if (guests.size > 0) {
    guests.forEach((g, key) => {
      if (g.inRide) return; // Skip guests in ride

      if (g.timeToFrustration - Date.now() <= 0) {
        const z = zones.get(g.zoneId);
        if (z) {
          z.queueCount = Math.max(0, z.queueCount - 1); // Decrement queue only
        }
        guests.delete(key);
        balance -= 5;
      }
    });
  }

  broadcast({
    eventType: "parkData",
    eventTimestamp: String(new Date()),
    source: "TS_WSS",
    data: {
      zones: Object.fromEntries(zones),
      guests: Object.fromEntries(guests),
    },
  });
  console.log(guests.size);
}, 1000);
//Websocket connection
wss.on("connection", (ws: WebSocket) => {
  console.log("Client connected");

  ws.on("message", (data) => {
    try {
      // Convert buffer to string
      const messageStr = data.toString();

      // Parse JSON
      const message = JSON.parse(messageStr);
      switch (message.eventType) {
        case "addToRide":
          const guestIDs = message.data as string[];
          if (!Array.isArray(guestIDs) || guestIDs.length === 0) {
            console.log("No guest IDs provided for addToRide");
            break;
          }

          // Group guests by zone
          const guestsByZone = new Map<string, Guest[]>();
          for (const guestId of guestIDs) {
            const guest = guests.get(guestId);
            if (!guest) continue;
            if (!guestsByZone.has(guest.zoneId)) {
              guestsByZone.set(guest.zoneId, []);
            }
            guestsByZone.get(guest.zoneId)!.push(guest);
          }

          for (const [zoneId, zoneGuests] of guestsByZone.entries()) {
            const zone = zones.get(zoneId);
            if (!zone) continue;

            const availableSlots = zone.rideCapacity - zone.rideCount;
            const guestsToAdd = zoneGuests.slice(0, availableSlots);

            if (guestsToAdd.length < zoneGuests.length) {
              broadcast({
                eventType: "addToRideError",
                eventTimestamp: String(new Date()),
                source: "TS_WSS",
                data: `Only ${availableSlots} guests could be added to zone ${zone.zoneName}`,
              });
            }

            for (const guest of guestsToAdd) {
              if (!guest.inRide) {
                zone.queueCount = Math.max(0, zone.queueCount - 1);
              }
              guest.inRide = true;
              zone.rideCount += 1;
              balance += 10;
            }
          }

          break;

        case "startRide": {
          const z = zones.get(message.data);
          if (z) {
            z.isRunning = true;
            broadcast({
              eventType: "rideRunning",
              eventTimestamp: String(new Date()),
              source: "TS_WSS",
              data: { zoneId: z.zoneId, durationSeconds: z.rideTime },
            });

            break;
          } else {
            console.warn(`NO ZONE WITH ID OF ${message.data}`);
            break;
          }
        }
        case "rideEnded": {
          const z = zones.get(message.data);
          if (!z) {
            return;
          }
          z.isRunning = false;
          z.rideCount = 0;
          guests.forEach((g, key) => {
            if (g.zoneId == z.zoneId && g.inRide) {
              guests.delete(key);
            }
          });
        }

        default:
          console.log(message);
      }
    } catch (e) {
      console.error("Error parsing message:", e);
    }
  });

  ws.on("close", () => {
    console.log("Client disconnected");
  });
});

console.log(`WebSocket server running at ws://localhost:${PORT}`);
