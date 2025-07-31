import { gameState } from './gameState';
import { PRESTIGE_UPGRADES, MILESTONE_REWARDS } from '../config/prestige';
import { GameBonuses } from '../config/types';

export function calculatePrestigeBonuses(): GameBonuses {
  let moneyMultiplier = 1;
  let guestPatienceBonus = 0;
  let startingBalance = 100;
  let upgradeDiscount = 0;

  // Base prestige bonus
  moneyMultiplier += gameState.prestige * 0.15;

  // Tier upgrade bonuses
  for (const [upgradeId, level] of gameState.prestigeUpgrades.entries()) {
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
    if (gameState.prestige >= milestone.prestige) {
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
    upgradeDiscount: Math.min(upgradeDiscount, 0.8),
  };
}

export function canPrestige(): boolean {
  const baseRequirement = 10;
  const scaledRequirement = baseRequirement * Math.pow(1.5, gameState.prestige);
  return gameState.balance >= scaledRequirement;
}

export function calculatePrestigePoints(): number {
  return 1 + Math.floor(gameState.prestige / 3);
}

export function getPrestigeRequirement(): number {
  return 10 * Math.pow(1.5, gameState.prestige);
}