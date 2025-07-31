import { gameState } from './gameState';
import { PRESTIGE_UPGRADES } from '../config/prestige';
import { DifficultyScaling } from '../config/types';

export function calculateDifficultyScaling(): DifficultyScaling {
  const baseDifficulty = {
    frustrationSpeedMultiplier: 1 + gameState.prestige * 0.15,
    leavingPenaltyMultiplier: 1 + gameState.prestige * 0.25,
    upgradeCostMultiplier: 1 + gameState.prestige * 0.2,
  };

  // Apply upgrade reductions
  const upgradeDiscountLevel = gameState.prestigeUpgrades.get("upgradeDiscount") || 0;
  const leavingPenaltyReductionLevel = gameState.prestigeUpgrades.get("leavingPenaltyReduction") || 0;

  const upgradeDiscountEffect = PRESTIGE_UPGRADES.find((u) => u.id === "upgradeDiscount")?.effect(upgradeDiscountLevel) || 0;
  const leavingPenaltyReductionEffect = PRESTIGE_UPGRADES.find((u) => u.id === "leavingPenaltyReduction")?.effect(leavingPenaltyReductionLevel) || 0;

  return {
    frustrationSpeedMultiplier: baseDifficulty.frustrationSpeedMultiplier,
    leavingPenaltyMultiplier: Math.max(1, baseDifficulty.leavingPenaltyMultiplier * (1 - leavingPenaltyReductionEffect)),
    upgradeCostMultiplier: Math.max(1, baseDifficulty.upgradeCostMultiplier * (1 - upgradeDiscountEffect)),
  };
}