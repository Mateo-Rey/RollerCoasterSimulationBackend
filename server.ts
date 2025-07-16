import { WebSocketServer, WebSocket } from "ws";

import fs from "fs";
import path from "path";
import { Guest, Zone, Message } from "./schema";
import { addGuest } from "./utils";
const PORT = 8080;

// Broadcast helper
function broadcast(Data: any, filterFn?: (ws: WebSocket) => boolean) {
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      if (!filterFn || filterFn(client)) {
        client.send(JSON.stringify(Data));
      }
    }
  }
}
let balance = 100;
let guestCounter = 0;
// Create WebSocket server
const wss = new WebSocketServer({ port: PORT });
const guests = new Map<string, Guest>();
const zones = new Map<string, Zone>();

//Use fs to get the zone path and read/parse the json Data into an array
const zonesPath = path.join(__dirname, "zones.json");
const zonesData = fs.readFileSync(zonesPath, "utf-8");
const zonesArray: Zone[] = JSON.parse(zonesData);

//set zones
for (const zone of zonesArray) {
  zones.set(zone.zoneId, zone);
}
//Add guest every second
setInterval(() => {
  if (wss.clients.size !== 2) return;
  const result = addGuest(zones, guests);
  if (result) {
    guestCounter++;
    const { guestId, zoneId } = result;
    broadcast({
      EventType: "zoneStatus",
      EventTimestamp: String(new Date()),
      Source: { ClientType: "TS_WSS" },
      Data: {
        zoneId: zoneId,
        queueCount: zones.get(zoneId)?.queueCount,
      },
    });
    broadcast({
      EventType: "guestData",
      EventTimestamp: String(new Date()),
      Source: { ClientType: "TS_WSS" },
      Data: { [guestId]: zoneId + "," + (guestCounter - 1) },
    });
    console.log({ [guestId]: zoneId + "," + (guestCounter - 1) });
  } else {
    broadcast({
      EventType: "zoneStatus",
      EventTimestamp: String(new Date()),
      Source: { ClientType: "TS_WSS" },
      Data: { data: "All zones full" },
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
        broadcast({
          EventType: "removeGuest",
          EventTimestamp: String(new Date()),
          Source: { ClientType: "TS_WSS" },
          Data: { guestId: g.id },
        });
        console.log({ guestId: g.id });
        guests.delete(key);
        balance -= 5;
      }
    });
  }
  broadcast(
    {
      EventType: "parkData",
      EventTimestamp: String(new Date()),
      Source: { ClientType: "TS_WSS" },
      Data: {
        zones: Object.fromEntries(zones),
        guests: Object.fromEntries(guests),
      },
    },
    (ws) => (ws as any).clientType == "react"
  );
}, 1000);
//Websocket connection
wss.on("connection", (ws: WebSocket) => {
  console.log("Client connected");
  (ws as any).clientType = "unknown";
  ws.on("message", (Data) => {
    try {
      // Convert buffer to string
      const messageStr = Data.toString();

      // Parse JSON
      const message = JSON.parse(messageStr);
      switch (message.EventType) {
        case "addToRide": {
          broadcast({
            EventType: "addToRide",
            EventTimestamp: Date.now(),
            Source: "REACT_UI",
            Data: { guests: message.Data.guests },
          }, (ws) => (ws as any).clientType == "unreal");
          const guestIDs = JSON.parse(message.Data.guests) as string[];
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
                EventType: "addToRideError",
                EventTimestamp: String(new Date()),
                Source: { ClientType: "TS_WSS" },
                Data: `Only ${availableSlots} guests could be added to zone ${zone.zoneName}`,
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
        }

        case "startRide": {
          const z = zones.get(message.Data);
          if (z) {
            z.isRunning = true;
            broadcast({
              EventType: "rideRunning",
              EventTimestamp: String(new Date()),
              Source: { ClientType: "TS_WSS" },
              Data: {
                zoneId: z.zoneId,
                durationSeconds: z.rideTime,
              },
            });
          } else {
            console.warn(`NO ZONE WITH ID OF ${message.Data}`);
          }
          break;
        }
        case "rideEnded": {
          const z = zones.get(message.Data);
          if (!z) {
            break;
          }
          z.isRunning = false;
          z.rideCount = 0;
          guests.forEach((g, key) => {
            if (g.zoneId == z.zoneId && g.inRide) {
              guests.delete(key);
            }
          });
          break;
        }

        case "identify": {
          const clientType = message.Data.client;
          (ws as any).clientType = clientType;
          console.log("Identified client as:", clientType);
          break;
        }

        case "generateQueues": {
          const zone1Pos = message.Data.queue1;
          const zone2Pos = message.Data.queue2;
          let zone1PosArr = [];
          let zone2PosArr = [];
          const z1 = zones.get("1");
          const z2 = zones.get("2");
          if (z1 && z2) {
            for (let i = 0; i < z1.queueCapacity; i++) {
              let pos: string[] = zone1Pos.split(" ");
              pos[0] = "X=" + String(Number(pos[0].slice(2)) - 150 * i);
              pos[1] = pos[1];
              pos[2] = pos[2];
              zone1PosArr.push(pos.join(","));
            }
            for (let i = 0; i < z2.queueCapacity; i++) {
              let pos: string[] = zone2Pos.split(" ");
              pos[0] = "X=" + String(Number(pos[0].slice(2)) - 150 * i);
              pos[1] = pos[1];
              pos[2] = pos[2];
              zone2PosArr.push(pos.join(","));
            }
            broadcast({
              EventType: "queueSlots",
              EventTimestamp: String(new Date()),
              Source: { ClientType: "TS_WSS" },
              Data: {
                queue1: JSON.stringify(zone1PosArr),
                queue2: JSON.stringify(zone2PosArr),
              },
            });
            console.log({
              queue1: JSON.stringify(zone1PosArr),
              queue2: JSON.stringify(zone2PosArr),
            });
          } else {
            console.log("ZONE 1 AND 2 NOT FOUND");
          }

          break;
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
    if (wss.clients.size !== 2) {
      guestCounter = 0;
      guests.clear();
      for (const z of zones.values()) {
        z.queueCount = 0;
        z.rideCount = 0;
        z.isRunning = false;
      }
    }
  });
});

console.log(`WebSocket server running at ws://localhost:${PORT}`);
