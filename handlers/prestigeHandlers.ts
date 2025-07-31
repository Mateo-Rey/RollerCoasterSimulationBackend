import { gameState } from '../game/gameState';
import { calculatePrestigeBonuses, canPrestige, calculatePrestigePoints, getPrestigeRequirement } from '../game/prestigeSystem';
import { calculateDifficultyScaling } from '../game/difficultySystem';
import { broadcast, createEvent } from '../helpers/broadcast';
import { validatePrestigeUpgrade, validateUpgradeCost } from '../helpers/validation';
import { PRESTIGE_UPGRADES, MILESTONE_REWARDS } from '../config/prestige';

export function handlePurchasePrestigeUpgrade(message: any, wss: any) {
  const { upgradeId } = message.Data;
  const validation = validatePrestigeUpgrade(upgradeId);
  
  if (!validation.valid) {
    broadcast(wss, createEvent("upgradeError", { message: validation.error }), 
      (ws) => (ws as any).clientType === "react");
    return;
  }

  const { upgrade, currentLevel } = validation;
  const cost = upgrade!.cost + Math.floor(currentLevel! / 3);

  if (!validateUpgradeCost(cost)) {
    broadcast(wss, createEvent("upgradeError", { message: "Not enough prestige points" }));
    return;
  }

  gameState.prestigePoints -= cost;
  gameState.prestigeUpgrades.set(upgradeId, currentLevel! + 1);

  // Recalculate bonuses and difficulty
  const bonuses = calculatePrestigeBonuses();
  const difficulty = calculateDifficultyScaling();
  gameState.moneyMultiplier = bonuses.moneyMultiplier;

  broadcast(wss, createEvent("prestigeUpgradePurchased", {
    upgradeId,
    newLevel: currentLevel! + 1,
    prestigePoints: gameState.prestigePoints,
    bonuses,
    difficulty,
  }), (ws) => (ws as any).clientType === "react");

  console.log(`Purchased ${upgradeId} upgrade, level ${currentLevel! + 1}`);
}

export function handlePrestigeReset(message: any, wss: any, zonesArray: any[]) {
  if (!canPrestige()) {
    const requirement = getPrestigeRequirement();
    broadcast(wss, createEvent("prestigeError", {
      message: `Cannot prestige yet. Need $${Math.floor(requirement)} first.`,
    }), (ws) => (ws as any).clientType === "react");
    return;
  }

  gameState.prestige += 1;
  gameState.prestigePoints += calculatePrestigePoints();

  // Unlock milestone features
  const milestone = MILESTONE_REWARDS.find(m => m.prestige === gameState.prestige);
  if (milestone) {
    milestone.unlocks.forEach(feature => gameState.unlockedFeatures.add(feature));
    
    broadcast(wss, createEvent("milestoneUnlocked", {
      milestone: milestone,
      newFeatures: milestone.unlocks,
    }), (ws) => (ws as any).clientType === "react");
  }

  // Recalculate all bonuses and difficulty
  const bonuses = calculatePrestigeBonuses();
  const difficulty = calculateDifficultyScaling();
  gameState.moneyMultiplier = bonuses.moneyMultiplier;

  // Reset game state with bonuses
  gameState.freezeTimers = false;
  gameState.guestCounter = 0;
  gameState.balance = bonuses.startingBalance;
  gameState.guests.clear();
  gameState.zones.clear();
  
  for (const zone of zonesArray) {
    gameState.zones.set(zone.zoneId, JSON.parse(JSON.stringify(zone)));
  }

  // Broadcast prestige completion
  broadcast(wss, createEvent("prestigeCompleted", {
    newPrestige: gameState.prestige,
    prestigePoints: gameState.prestigePoints,
    difficulty,
    message: `Prestige ${gameState.prestige} completed! Difficulty increased but you gained prestige points!`,
  }));

  // Immediately broadcast the new park state
  broadcast(wss, createEvent("parkData", {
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
  }), (ws) => (ws as any).clientType === "react");

  console.log(`Prestiged! New level: ${gameState.prestige}, Points: ${gameState.prestigePoints}, Difficulty scaling: ${JSON.stringify(difficulty)}`);
}