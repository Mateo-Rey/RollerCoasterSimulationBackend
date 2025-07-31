import { PrestigeUpgrade, MilestoneReward } from './types';

export const PRESTIGE_UPGRADES: PrestigeUpgrade[] = [
  {
    id: "moneyBoost",
    name: "Money Boost",
    description: "Increases money earned from rides",
    cost: 1,
    maxLevel: 20,
    effect: (level) => 0.15 * level,
  },
  {
    id: "guestPatience",
    name: "Guest Patience",
    description: "Counteracts difficulty increases to guest patience",
    cost: 2,
    maxLevel: 25,
    effect: (level) => 3 * level,
  },
  {
    id: "startingMoney",
    name: "Starting Capital",
    description: "Begin each prestige with more money",
    cost: 2,
    maxLevel: 15,
    effect: (level) => 75 * level,
  },
  {
    id: "upgradeDiscount",
    name: "Upgrade Efficiency",
    description: "Reduces the difficulty cost multiplier",
    cost: 3,
    maxLevel: 12,
    effect: (level) => 0.08 * level,
  },
  {
    id: "leavingPenaltyReduction",
    name: "Damage Control",
    description: "Reduces money lost when guests leave",
    cost: 2,
    maxLevel: 15,
    effect: (level) => 0.1 * level,
  },
];

export const MILESTONE_REWARDS: MilestoneReward[] = [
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