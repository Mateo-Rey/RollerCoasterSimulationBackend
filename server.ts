import { WebSocketServer, WebSocket } from "ws";
import fs from "fs";
import path from "path";
import { Zone } from "./schema";
import { addGuest } from "./helpers/guestCreation";
import { gameState } from "./game/gameState";
import {
  calculatePrestigeBonuses,
  getPrestigeRequirement,
} from "./game/prestigeSystem";
import { calculateDifficultyScaling } from "./game/difficultySystem";
import { broadcast, createEvent } from "./helpers/broadcast";
import { handleGuestLeaving } from "./handlers/gameHandlers";
import {
  handleZoneUpgrade,
  handleGlobalUpgrade,
  handleAddToRide,
  handleStartRide,
  handleRideEnded,
  handlePurchasePrestigeUpgrade,
  handlePrestigeReset,
} from "./handlers";
import { PORT, GUEST_SPAWN_INTERVAL } from "./config/constants";
import { PRESTIGE_UPGRADES, MILESTONE_REWARDS } from "./config/prestige";

// Calculate initial bonuses and difficulty
let bonuses = calculatePrestigeBonuses();
let difficulty = calculateDifficultyScaling();
gameState.moneyMultiplier = bonuses.moneyMultiplier;

// Create WebSocket server
const wss = new WebSocketServer({ port: PORT });

// Load zones

function loadZones(): Zone[] {
  const zonesPath = path.join(__dirname, "zones.json");
  const zonesData = fs.readFileSync(zonesPath, "utf-8");
  return JSON.parse(zonesData); // returns a deep clone
}

const zonesArray: Zone[] = loadZones();

// Set zones
for (const zone of zonesArray) {
  gameState.zones.set(zone.zoneId, zone);
}

// Guest spawn timer
const guestSpawnTimer = setInterval(() => {
  if (wss.clients.size !== 2) return;

  if (gameState.balance < 0) {
    broadcast(wss, createEvent("gameOver", {}));
    return;
  }

  const thirdZone = gameState.unlockedFeatures.has("newZone");
  const result = addGuest(gameState.zones, gameState.guests, thirdZone);

  if (result) {
    gameState.guestCounter++;
    const { guestId, zoneId } = result;

    // Apply patience bonuses to new guest
    const guest = gameState.guests.get(guestId);
    if (guest) {
      guest.timeToFrustration += bonuses.guestPatienceBonus;
    }

    broadcast(
      wss,
      createEvent("zoneStatus", {
        zoneId: zoneId,
        queueCount: gameState.zones.get(zoneId)?.queueCount,
      }),
      (ws) => (ws as any).clientType === "react"
    );

    broadcast(
      wss,
      createEvent("guestData", {
        [guestId + "," + guest?.timeToFrustration]:
          zoneId + "," + (gameState.guestCounter - 1),
      })
    );
    console.log({
      [guestId + "," + guest?.timeToFrustration]:
        zoneId + "," + (gameState.guestCounter - 1),
    });
  } else {
    broadcast(
      wss,
      createEvent("zoneStatus", { data: "All zones full" }),
      (ws) => (ws as any).clientType === "react"
    );
  }

  // Process guest frustration
  if (gameState.guests.size > 0 && !gameState.freezeTimers) {
    gameState.guests.forEach((guest, key) => {
      if (guest.inRide) return;

      if (guest.timeToFrustration <= 0) {
        handleGuestLeaving(wss, guest, difficulty);
      } else if (guest.timeToFrustration > 0) {
        const frustrationDecrease = difficulty.frustrationSpeedMultiplier;
        guest.timeToFrustration -= frustrationDecrease;
        guest.timeToFrustration = Math.ceil(guest.timeToFrustration);
      }
    });
  }
  //Broadcast park data for unreal engine
  broadcast(
    wss,
    createEvent("unrealParkData", {
      balance: gameState.balance.toFixed(0),
      prestige: gameState.prestige,
      prestigePoints: gameState.prestigePoints,
    }),
    (ws) => (ws as any).clientType === "unreal"
  );
  // Broadcast park data
  broadcast(
    wss,
    createEvent("parkData", {
      zones: Object.fromEntries(gameState.zones),
      guests: Object.fromEntries(gameState.guests),
      balance: gameState.balance,
      prestige: gameState.prestige,
      prestigePoints: gameState.prestigePoints,
      bonuses,
      difficulty,
      unlockedFeatures: Array.from(gameState.unlockedFeatures),
      prestigeUpgrades: PRESTIGE_UPGRADES,
      currentUpgrades: Object.fromEntries(gameState.prestigeUpgrades),
      prestigeRequirement: getPrestigeRequirement(),
    }),
    (ws) => (ws as any).clientType === "react"
  );
}, GUEST_SPAWN_INTERVAL);

// WebSocket connection handler
wss.on("connection", (ws: WebSocket) => {
  console.log("Client connected");
  (ws as any).clientType = "unknown";

  // Send prestige system data on connection

  broadcast(
    wss,
    createEvent("prestigeSystemData", {
      prestigeUpgrades: PRESTIGE_UPGRADES,
      milestoneRewards: MILESTONE_REWARDS,
      currentUpgrades: Object.fromEntries(gameState.prestigeUpgrades),
      prestigePoints: gameState.prestigePoints,
      canPrestige: gameState.balance >= getPrestigeRequirement(),
      bonuses,
      difficulty,
      prestigeRequirement: getPrestigeRequirement(),
    }),
    (ws) => (ws as any).clientType === "react"
  );

  ws.on("message", (data) => {
    try {
      const messageStr = data.toString();
      const message = JSON.parse(messageStr);

      switch (message.EventType) {
        case "addToRide":
          handleAddToRide(message, wss);
          break;

        case "startRide":
          handleStartRide(message, wss);
          break;

        case "rideEnded":
          handleRideEnded(message);
          break;

        case "identify":
          const clientType = message.Data.client;
          (ws as any).clientType = clientType;
          console.log("Identified client as:", clientType);
          break;

        case "generateQueues":
          handleGenerateQueues(message, wss);
          break;

        case "zoneUpgrade":
          handleZoneUpgrade(message, wss, bonuses, difficulty);
          break;

        case "globalUpgrade":
          handleGlobalUpgrade(message, wss, bonuses, difficulty);
          break;

        case "purchasePrestigeUpgrade":
          handlePurchasePrestigeUpgrade(message, wss);
          // Recalculate bonuses after upgrade
          bonuses = calculatePrestigeBonuses();
          difficulty = calculateDifficultyScaling();
          gameState.moneyMultiplier = bonuses.moneyMultiplier;
          break;

        case "prestigeReset":
          const newCloneArr: Zone[] = loadZones();
          handlePrestigeReset(message, wss, newCloneArr);
          // Recalculate bonuses after prestige
          bonuses = calculatePrestigeBonuses();
          difficulty = calculateDifficultyScaling();
          gameState.moneyMultiplier = bonuses.moneyMultiplier;
          break;

        case "unrealReady":
          gameState.unrealReady = true;
          break;

        case "restart":
          handleRestart(wss, zonesArray);
          bonuses = calculatePrestigeBonuses();
          difficulty = calculateDifficultyScaling();
          gameState.moneyMultiplier = bonuses.moneyMultiplier;
          break;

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
      // Reset to initial state but keep prestige progress
      gameState.guestCounter = 0;
      gameState.unrealReady = false;
      gameState.balance = bonuses.startingBalance;
      gameState.guests.clear();
      gameState.zones.clear();
      for (const zone of zonesArray) {
        gameState.zones.set(zone.zoneId, JSON.parse(JSON.stringify(zone)));
      }
    }
  });
});

// Additional handler functions
function handleGenerateQueues(message: any, wss: any) {
  const zone1Pos = message.Data.queue1;
  const zone2Pos = message.Data.queue2;
  const zone3Pos = message.Data.queue3;
  let zone1PosArr = [];
  let zone2PosArr = [];
  let zone3PosArr = [];

  const z1 = gameState.zones.get("1");
  const z2 = gameState.zones.get("2");
  const z3 = gameState.zones.get("3");

  if (z1 && z2 && z3) {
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

    for (let i = 0; i < z3.queueCapacity; i++) {
      let pos: string[] = zone3Pos.split(" ");
      pos[0] = pos[0];
      pos[1] = "Y=" + String(Number(pos[1].slice(2)) + 150 * i);
      pos[2] = pos[2];
      zone3PosArr.push(pos.join(","));
    }

    broadcast(
      wss,
      createEvent("queueSlots", {
        queue1: JSON.stringify(zone1PosArr),
        queue2: JSON.stringify(zone2PosArr),
        queue3: JSON.stringify(zone3PosArr),
      })
    );

    console.log({
      queue1: JSON.stringify(zone1PosArr),
      queue2: JSON.stringify(zone2PosArr),
      queue3: JSON.stringify(zone3PosArr),
    });
  } else {
    console.log("ZONE 1, 2, AND 3 NOT FOUND");
  }
}

function handleRestart(wss: any, zonesArray: Zone[]) {
  gameState.fullReset();

  gameState.zones.clear();
  for (const zone of zonesArray) {
    gameState.zones.set(zone.zoneId, JSON.parse(JSON.stringify(zone)));
  }

  broadcast(wss, createEvent("restartUnreal", { restart: "restart" }));
}

console.log(`WebSocket server running at ws://localhost:${PORT}`);
console.log(
  `Prestige system initialized with ${PRESTIGE_UPGRADES.length} upgrades and ${MILESTONE_REWARDS.length} milestones`
);
