export interface PrestigeUpgrade {
  id: string;
  name: string;
  description: string;
  cost: number;
  maxLevel: number;
  effect: (level: number) => number;
}

export interface MilestoneReward {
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

export interface DifficultyScaling {
  frustrationSpeedMultiplier: number;
  leavingPenaltyMultiplier: number;
  upgradeCostMultiplier: number;
}

export interface GameBonuses {
  moneyMultiplier: number;
  guestPatienceBonus: number;
  startingBalance: number;
  upgradeDiscount: number;
}