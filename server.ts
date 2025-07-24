import { WebSocketServer, WebSocket } from "ws";

import fs from "fs";
import path from "path";
import { Guest, Zone, Message } from "./schema";
import { addGuest } from "./utils";

const PORT = 8080;

// Prestige System Configuration
interface PrestigeUpgrade {
  id: string;
  name: string;
  description: string;
  cost: number;
  maxLevel: number;
  effect: (level: number) => number;
}

interface MilestoneReward {
  prestige: number;
  name: string;
  description: string;
  unlocks: string[];
  bonuses: {
    moneyMultiplier?: number;
    guestSpawnRate?: number;
    zoneUpgradeDiscount?: number;
    globalUpgradeDiscount?: number;
    startingBalance?: number;
  };
}

// Difficulty scaling configuration
interface DifficultyScaling {
  frustrationSpeedMultiplier: number; // How much faster guests get frustrated
  leavingPenaltyMultiplier: number;   // Money lost when guests leave
  upgradeCostMultiplier: number;      // How much more expensive upgrades become
}

// Prestige tier upgrades (available at every prestige level)
const PRESTIGE_UPGRADES: PrestigeUpgrade[] = [
  {
    id: "moneyBoost",
    name: "Money Boost",
    description: "Increases money earned from rides",
    cost: 1,
    maxLevel: 20,
    effect: (level) => 0.15 * level, // 15% per level
  },
  {
    id: "guestPatience",
    name: "Guest Patience",
    description: "Counteracts difficulty increases to guest patience",
    cost: 2, // More expensive since difficulty increases
    maxLevel: 25, // Higher max since we need to counter difficulty
    effect: (level) => 3 * level, // 3 seconds per level
  },
  {
    id: "startingMoney",
    name: "Starting Capital",
    description: "Begin each prestige with more money",
    cost: 2,
    maxLevel: 15, // Increased max level
    effect: (level) => 75 * level, // Increased from 50 to 75
  },
  {
    id: "upgradeDiscount",
    name: "Upgrade Efficiency",
    description: "Reduces the difficulty cost multiplier",
    cost: 3,
    maxLevel: 12, // Increased max
    effect: (level) => 0.08 * level, // 8% reduction per level
  },
  {
    id: "leavingPenaltyReduction",
    name: "Damage Control",
    description: "Reduces money lost when guests leave",
    cost: 2,
    maxLevel: 15,
    effect: (level) => 0.1 * level, // 10% reduction per level
  },
];

// Milestone rewards every 3 prestiges
const MILESTONE_REWARDS: MilestoneReward[] = [
  {
    prestige: 3,
    name: "Bronze Tier",
    description: "Unlock automation features",
    unlocks: ["autoRide"],
    bonuses: {
      moneyMultiplier: 0.25,
      startingBalance: 200,
    },
  },
  {
    prestige: 6,
    name: "Silver Tier",
    description: "Unlock new zone",
    unlocks: ["newZone"],
    bonuses: {
      moneyMultiplier: 0.5,
      startingBalance: 500,
    },
  },
  {
    prestige: 9,
    name: "Gold Tier",
    description: "Advanced park management",
    unlocks: ["smartQueue"],
    bonuses: {
      moneyMultiplier: 0.75,
      startingBalance: 1000,
    },
  },
];

// Prestige system state
let prestigeUpgrades = new Map<string, number>(); // upgradeId -> level
let unlockedFeatures = new Set<string>();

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

// Calculate difficulty scaling based on prestige level
function calculateDifficultyScaling(): DifficultyScaling {
  const baseDifficulty = {
    frustrationSpeedMultiplier: 1 + (prestige * 0.15), // 15% faster per prestige
    leavingPenaltyMultiplier: 1 + (prestige * 0.25), // 25% more penalty per prestige
    upgradeCostMultiplier: 1 + (prestige * 0.2), // 20% more expensive per prestige
  };

  // Apply upgrade reductions
  const upgradeDiscountLevel = prestigeUpgrades.get("upgradeDiscount") || 0;
  const leavingPenaltyReductionLevel = prestigeUpgrades.get("leavingPenaltyReduction") || 0;

  // Reduce difficulty multipliers based on upgrades
  const upgradeDiscountEffect = PRESTIGE_UPGRADES.find(u => u.id === "upgradeDiscount")?.effect(upgradeDiscountLevel) || 0;
  const leavingPenaltyReductionEffect = PRESTIGE_UPGRADES.find(u => u.id === "leavingPenaltyReduction")?.effect(leavingPenaltyReductionLevel) || 0;

  return {
    frustrationSpeedMultiplier: baseDifficulty.frustrationSpeedMultiplier,
    leavingPenaltyMultiplier: Math.max(1, baseDifficulty.leavingPenaltyMultiplier * (1 - leavingPenaltyReductionEffect)),
    upgradeCostMultiplier: Math.max(1, baseDifficulty.upgradeCostMultiplier * (1 - upgradeDiscountEffect)),
  };
}

// Calculate prestige bonuses
function calculatePrestigeBonuses() {
  let moneyMultiplier = 1;
  let guestPatienceBonus = 0;
  let startingBalance = 100;
  let upgradeDiscount = 0;
  // Base prestige bonus (reduced to balance difficulty)
  moneyMultiplier += prestige * 0.15; // Reduced from 0.2 to 0.15

  // Tier upgrade bonuses
  for (const [upgradeId, level] of prestigeUpgrades.entries()) {
    const upgrade = PRESTIGE_UPGRADES.find((u) => u.id === upgradeId);
    if (!upgrade) continue;

    const effectValue = upgrade.effect(level);

    switch (upgradeId) {
      case "moneyBoost":
        moneyMultiplier += effectValue;
        break;
      case "guestPatience":
        guestPatienceBonus += effectValue;
        break;
      case "startingMoney":
        startingBalance += effectValue;
        break;
      case "upgradeDiscount":
        upgradeDiscount += effectValue;
        break;
    }
  }

  // Milestone bonuses
  for (const milestone of MILESTONE_REWARDS) {
    if (prestige >= milestone.prestige) {
      if (milestone.bonuses.moneyMultiplier) {
        moneyMultiplier += milestone.bonuses.moneyMultiplier;
      }
      if (milestone.bonuses.startingBalance) {
        startingBalance += milestone.bonuses.startingBalance;
      }
      if (milestone.bonuses.zoneUpgradeDiscount) {
        upgradeDiscount += milestone.bonuses.zoneUpgradeDiscount;
      }
      if (milestone.bonuses.globalUpgradeDiscount) {
        upgradeDiscount += milestone.bonuses.globalUpgradeDiscount;
      }
    }
  }

  return {
    moneyMultiplier,
    guestPatienceBonus,
    startingBalance,
    upgradeDiscount: Math.min(upgradeDiscount, 0.8), // Cap at 80% discount
  };
}

// Get available milestone rewards
function getAvailableMilestones() {
  return MILESTONE_REWARDS.filter((m) => prestige >= m.prestige);
}

// Check if prestige is available (increased requirement)
function canPrestige() {
  const baseRequirement = 10;
  const scaledRequirement = baseRequirement * Math.pow(1.5, prestige); // Exponential scaling
  return balance >= scaledRequirement;
}

// Calculate prestige points earned
function calculatePrestigePoints() {
  // Base: 1 point per prestige, bonus points for higher prestiges
  return 1 + Math.floor(prestige / 3);
}

let balance = 100;
let guestCounter = 0;
let freezeTimers = false;
let unrealReady = false;
let prestige = 0;
let prestigePoints = 0;

// Calculate initial bonuses and difficulty
let bonuses = calculatePrestigeBonuses();
let difficulty = calculateDifficultyScaling();
let moneyMultiplier = bonuses.moneyMultiplier;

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

//Add guest every second (or faster with bonuses)
const guestSpawnTimer = setInterval(() => {
  if (wss.clients.size != 1 && balance > 0) return;

  const result = addGuest(zones, guests);
  if (result) {
    guestCounter++;
    const { guestId, zoneId } = result;

    // Apply patience bonuses and difficulty to new guest
    const guest = guests.get(guestId);
    if (guest) {
      // Add upgrade bonuses
      guest.timeToFrustration += bonuses.guestPatienceBonus;
    }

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

  if (guests.size > 0 && !freezeTimers) {
    guests.forEach((g, key) => {
      if (g.inRide) return; // Skip guests in ride

      if (g.timeToFrustration <= 0) {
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
        
        // Apply difficulty-scaled penalty for losing guests
        const basePenalty = 5;
        const scaledPenalty = Math.floor(basePenalty * difficulty.leavingPenaltyMultiplier);
        balance -= scaledPenalty;
        
        // Broadcast penalty notification
        broadcast({
          EventType: "guestLeft",
          EventTimestamp: String(new Date()),
          Source: { ClientType: "TS_WSS" },
          Data: { 
            guestId: g.id,
            penalty: scaledPenalty,
            message: `Lost $${scaledPenalty} from frustrated guest leaving!`
          },
        });
      } else if (g.timeToFrustration > 0) {
        // Apply difficulty multiplier to frustration speed
        const frustrationDecrease = difficulty.frustrationSpeedMultiplier;
        g.timeToFrustration -= frustrationDecrease;
        g.timeToFrustration = Math.ceil(g.timeToFrustration);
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
        balance,
        prestige,
        prestigePoints,
        bonuses,
        difficulty,
        unlockedFeatures: Array.from(unlockedFeatures),
        availableMilestones: getAvailableMilestones(),
        prestigeRequirement: 10 * Math.pow(1.5, prestige),
      },
    },
    (ws) => (ws as any).clientType == "react"
  );
}, 1000);

//Websocket connection
wss.on("connection", (ws: WebSocket) => {
  console.log("Client connected");
  (ws as any).clientType = "unknown";

  // Send prestige system data on connection
  ws.send(
    JSON.stringify({
      EventType: "prestigeSystemData",
      EventTimestamp: String(new Date()),
      Source: { ClientType: "TS_WSS" },
      Data: {
        prestigeUpgrades: PRESTIGE_UPGRADES,
        milestoneRewards: MILESTONE_REWARDS,
        currentUpgrades: Object.fromEntries(prestigeUpgrades),
        prestigePoints,
        canPrestige: canPrestige(),
        bonuses,
        difficulty,
        prestigeRequirement: 10 * Math.pow(1.5, prestige),
      },
    })
  );

  ws.on("message", (Data) => {
    try {
      // Convert buffer to string
      const messageStr = Data.toString();

      // Parse JSON
      const message = JSON.parse(messageStr);
      switch (message.EventType) {
        case "addToRide": {
          broadcast(
            {
              EventType: "addToRide",
              EventTimestamp: Date.now(),
              Source: { ClientType: "TS_WSS" },
              Data: { guests: message.Data.guests },
            },
            (ws) => (ws as any).clientType == "unreal"
          );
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
              switch (guest.type) {
                case "kid": {
                  balance += 12 * moneyMultiplier;
                  break;
                }
                case "teen": {
                  balance += 10 * moneyMultiplier;
                  break;
                }
                case "adult": {
                  balance += 8 * moneyMultiplier;
                  break;
                }
                case "senior": {
                  balance += 5 * moneyMultiplier;
                  break;
                }
              }
            }
          }

          break;
        }

        case "startRide": {
          const z = zones.get(message.Data.zoneId);
          const guestArr = message.Data.guests;
          if (z) {
            z.isRunning = true;
            console.log("RIDE RUNNING");
            broadcast({
              EventType: "rideRunning",
              EventTimestamp: String(new Date()),
              Source: { ClientType: "TS_WSS" },
              Data: {
                zoneId: z.zoneId,
                durationSeconds: z.rideTime,
                guests: guestArr,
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

        case "zoneUpgrade": {
          const { zoneId, upgradeType } = message.Data;
          const z = zones.get(zoneId);
          if (z) {
            // Apply both upgrade discount and difficulty cost multiplier
            const discount = 1 - bonuses.upgradeDiscount;
            const finalCostMultiplier = discount * difficulty.upgradeCostMultiplier;

            if (upgradeType == "reduceRideTime" && balance >= 150 * finalCostMultiplier) {
              balance -= Math.floor(150 * finalCostMultiplier);
              z.rideTime -= 2;
            } else if (
              upgradeType == "increaseQueueCapacity" &&
              balance >= 300 * finalCostMultiplier
            ) {
              balance -= Math.floor(300 * finalCostMultiplier);
              z.queueCapacity += 1;
            } else if (
              upgradeType == "increaseRideCapacity" &&
              balance >= 350 * finalCostMultiplier
            ) {
              balance -= Math.floor(350 * finalCostMultiplier);
              z.rideCapacity += 1;
            }
          }
          break;
        }

        case "globalUpgrade": {
          const { upgradeType } = message.Data;
          // Apply both upgrade discount and difficulty cost multiplier
          const discount = 1 - bonuses.upgradeDiscount;
          const finalCostMultiplier = discount * difficulty.upgradeCostMultiplier;

          if (upgradeType == "moneyMultiplier" && balance >= 500 * finalCostMultiplier) {
            balance -= Math.floor(500 * finalCostMultiplier);
            moneyMultiplier += 0.2;
          } else if (
            upgradeType == "extendGuestTimersTemporary" &&
            balance >= 250 * finalCostMultiplier
          ) {
            balance -= Math.floor(250 * finalCostMultiplier);
            guests.forEach((g) => {
              g.timeToFrustration += 10;
            });
          } else if (
            upgradeType == "freezeGuestTimers" &&
            balance >= 100 * finalCostMultiplier
          ) {
            balance -= Math.floor(100 * finalCostMultiplier);
            freezeTimers = true;
            setTimeout(() => {
              freezeTimers = false;
              broadcast({
                EventType: "unfreezeGuestTimers",
                EventTimestamp: String(new Date()),
                Source: { ClientType: "TS_WSS" },
                Data: { unfreeze: "unfreeze" },
              });
            }, 5000);
          }
          break;
        }

        case "purchasePrestigeUpgrade": {
          const { upgradeId } = message.Data;
          const upgrade = PRESTIGE_UPGRADES.find((u) => u.id === upgradeId);

          if (!upgrade) {
            broadcast({
              EventType: "upgradeError",
              EventTimestamp: String(new Date()),
              Source: { ClientType: "TS_WSS" },
              Data: { message: "Upgrade not found" },
            });
            break;
          }

          const currentLevel = prestigeUpgrades.get(upgradeId) || 0;
          const cost = upgrade.cost + Math.floor(currentLevel / 3); // Cost increases every 3 levels

          if (currentLevel >= upgrade.maxLevel) {
            broadcast({
              EventType: "upgradeError",
              EventTimestamp: String(new Date()),
              Source: { ClientType: "TS_WSS" },
              Data: { message: "Upgrade already at max level" },
            });
            break;
          }

          if (prestigePoints < cost) {
            broadcast({
              EventType: "upgradeError",
              EventTimestamp: String(new Date()),
              Source: { ClientType: "TS_WSS" },
              Data: { message: "Not enough prestige points" },
            });
            break;
          }

          prestigePoints -= cost;
          prestigeUpgrades.set(upgradeId, currentLevel + 1);

          // Recalculate bonuses and difficulty
          bonuses = calculatePrestigeBonuses();
          difficulty = calculateDifficultyScaling();
          moneyMultiplier = bonuses.moneyMultiplier;

          broadcast({
            EventType: "prestigeUpgradePurchased",
            EventTimestamp: String(new Date()),
            Source: { ClientType: "TS_WSS" },
            Data: {
              upgradeId,
              newLevel: currentLevel + 1,
              prestigePoints,
              bonuses,
              difficulty,
            },
          });

          console.log(
            `Purchased ${upgradeId} upgrade, level ${currentLevel + 1}`
          );
          break;
        }

        case "prestigeReset": {
          if (!canPrestige()) {
            const requirement = 10 * Math.pow(1.5, prestige);
            broadcast({
              EventType: "prestigeError",
              EventTimestamp: String(new Date()),
              Source: { ClientType: "TS_WSS" },
              Data: { message: `Cannot prestige yet. Need $${Math.floor(requirement)} first.` },
            });
            break;
          }

          prestige += 1;
          prestigePoints += calculatePrestigePoints();

          // Unlock milestone features
          const milestone = MILESTONE_REWARDS.find(
            (m) => m.prestige === prestige
          );
          if (milestone) {
            milestone.unlocks.forEach((feature) =>
              unlockedFeatures.add(feature)
            );

            broadcast({
              EventType: "milestoneUnlocked",
              EventTimestamp: String(new Date()),
              Source: { ClientType: "TS_WSS" },
              Data: {
                milestone: milestone,
                newFeatures: milestone.unlocks,
              },
            });
            console.log({
              EventType: "milestoneUnlocked",
              EventTimestamp: String(new Date()),
              Source: { ClientType: "TS_WSS" },
              Data: {
                milestone: milestone,
                newFeatures: milestone.unlocks,
              },
            });
          }

          // Recalculate all bonuses and difficulty
          bonuses = calculatePrestigeBonuses();
          difficulty = calculateDifficultyScaling();
          moneyMultiplier = bonuses.moneyMultiplier;

          // Reset game state with bonuses
          balance = bonuses.startingBalance;
          guestCounter = 0;
          freezeTimers = false;

          // Reset zones
          zones.clear();
          for (const zone of zonesArray) {
            const newZone = JSON.parse(JSON.stringify(zone));
            zones.set(newZone.zoneId, newZone);
          }

          // Reset guests
          guests.clear();

          // Broadcast prestige completion
          broadcast({
            EventType: "prestigeCompleted",
            EventTimestamp: String(new Date()),
            Source: { ClientType: "TS_WSS" },
            Data: {
              newPrestige: prestige,
              prestigePoints,
              difficulty,
              message: `Prestige ${prestige} completed! Difficulty increased but you gained prestige points!`
            },
          });

          // Immediately broadcast the new park state
          broadcast({
            EventType: "parkData",
            EventTimestamp: String(new Date()),
            Source: { ClientType: "TS_WSS" },
            Data: {
              zones: Object.fromEntries(zones),
              guests: Object.fromEntries(guests),
              balance,
              prestige,
              prestigePoints,
              bonuses,
              difficulty,
              unlockedFeatures: Array.from(unlockedFeatures),
              availableMilestones: getAvailableMilestones(),
              prestigeRequirement: 10 * Math.pow(1.5, prestige),
            },
          });

          console.log(
            `Prestiged! New level: ${prestige}, Points: ${prestigePoints}, Difficulty scaling: ${JSON.stringify(difficulty)}`
          );
          break;
        }

        case "unrealReady": {
          unrealReady = true;
          break;
        }

        case "restart": {
          console.log("restarting unreal engine");
          broadcast({
            EventType: "restartUnreal",
            EventTimestamp: String(new Date()),
            Source: { ClientType: "TS_WSS" },
            Data: { restart: "restart" },
          });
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
    if (wss.clients.size != 1) {
      // Reset to initial state but keep prestige progress
      guestCounter = 0;
      unrealReady = false;
      balance = bonuses.startingBalance;
      guests.clear();
      zones.clear();
      for (const zone of zonesArray) {
        zones.set(zone.zoneId, JSON.parse(JSON.stringify(zone)));
      }
    }
  });
});

console.log(`WebSocket server running at ws://localhost:${PORT}`);
console.log(
  `Prestige system initialized with ${PRESTIGE_UPGRADES.length} upgrades and ${MILESTONE_REWARDS.length} milestones`
);