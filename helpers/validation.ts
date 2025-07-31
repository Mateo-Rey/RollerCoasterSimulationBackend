import { gameState } from '../game/gameState';
import { PRESTIGE_UPGRADES } from '../config/prestige';

export function validatePrestigeUpgrade(upgradeId: string): {
  valid: boolean;
  upgrade?: any;
  currentLevel?: number;
  error?: string;
} {
  const upgrade = PRESTIGE_UPGRADES.find((u) => u.id === upgradeId);
  
  if (!upgrade) {
    return { valid: false, error: "Upgrade not found" };
  }

  const currentLevel = gameState.prestigeUpgrades.get(upgradeId) || 0;
  
  if (currentLevel >= upgrade.maxLevel) {
    return { valid: false, error: "Upgrade already at max level" };
  }

  return { valid: true, upgrade, currentLevel };
}

export function validateUpgradeCost(cost: number): boolean {
  return gameState.prestigePoints >= cost;
}

export function validateZoneUpgrade(zoneId: string, upgradeType: string, cost: number): boolean {
  const zone = gameState.zones.get(zoneId);
  return zone !== undefined && gameState.balance >= cost;
}