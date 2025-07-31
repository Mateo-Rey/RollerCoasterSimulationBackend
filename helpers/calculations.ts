import { GameBonuses, DifficultyScaling } from '../config/types';

export function calculateFinalCost(baseCost: number, bonuses: GameBonuses, difficulty: DifficultyScaling): number {
  const discount = 1 - bonuses.upgradeDiscount;
  const finalCostMultiplier = discount * difficulty.upgradeCostMultiplier;
  return Math.floor(baseCost * finalCostMultiplier);
}

export function calculateScaledPenalty(basePenalty: number, difficulty: DifficultyScaling): number {
  return Math.floor(basePenalty * difficulty.leavingPenaltyMultiplier);
}