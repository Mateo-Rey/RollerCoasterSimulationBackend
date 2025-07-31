import { gameState } from '../game/gameState';
import { calculateFinalCost, calculateScaledPenalty } from '../helpers/calculations';
import { broadcast, createEvent } from '../helpers/broadcast';
import { BASE_COSTS, PENALTIES } from '../config/constants';
import { GameBonuses, DifficultyScaling } from '../config/types';

export function handleZoneUpgrade(
  message: any,
  wss: any,
  bonuses: GameBonuses,
  difficulty: DifficultyScaling
) {
  const { zoneId, upgradeType } = message.Data;
  const zone = gameState.zones.get(zoneId);
  
  if (!zone) return;

  let baseCost = 0;
  let upgradeAction: () => void = () => {};

  switch (upgradeType) {
    case "reduceRideTime":
      baseCost = BASE_COSTS.REDUCE_RIDE_TIME;
      upgradeAction = () => zone.rideTime -= 2;
      break;
    case "increaseQueueCapacity":
      baseCost = BASE_COSTS.INCREASE_QUEUE_CAPACITY;
      upgradeAction = () => zone.queueCapacity += 1;
      break;
    case "increaseRideCapacity":
      baseCost = BASE_COSTS.INCREASE_RIDE_CAPACITY;
      upgradeAction = () => zone.rideCapacity += 1;
      break;
    default:
      return;
  }

  const finalCost = calculateFinalCost(baseCost, bonuses, difficulty);
  
  if (gameState.balance >= finalCost) {
    gameState.balance -= finalCost;
    upgradeAction();
  }
}

export function handleGlobalUpgrade(
  message: any,
  wss: any,
  bonuses: GameBonuses,
  difficulty: DifficultyScaling
) {
  const { upgradeType } = message.Data;

  switch (upgradeType) {
    case "moneyMultiplier":
      const moneyMultiplierCost = calculateFinalCost(BASE_COSTS.MONEY_MULTIPLIER, bonuses, difficulty);
      if (gameState.balance >= moneyMultiplierCost) {
        gameState.balance -= moneyMultiplierCost;
        bonuses.moneyMultiplier += 0.2;
      }
      break;

    case "extendGuestTimersTemporary":
      const extendTimersCost = calculateFinalCost(BASE_COSTS.EXTEND_GUEST_TIMERS, bonuses, difficulty);
      if (gameState.balance >= extendTimersCost) {
        gameState.balance -= extendTimersCost;
        gameState.guests.forEach((g) => {
          g.timeToFrustration += 10;
        });
      }
      break;

    case "freezeGuestTimers":
      const freezeCost = calculateFinalCost(BASE_COSTS.FREEZE_GUEST_TIMERS, bonuses, difficulty);
      if (gameState.balance >= freezeCost) {
        gameState.balance -= freezeCost;
        gameState.freezeTimers = true;
        setTimeout(() => {
          gameState.freezeTimers = false;
          broadcast(wss, createEvent("unfreezeGuestTimers", { unfreeze: "unfreeze" }), 
            (ws) => (ws as any).clientType === "react");
        }, 5000);
      }
      break;
  }
}

export function handleGuestLeaving(wss: any, guest: any, difficulty: DifficultyScaling) {
  const zone = gameState.zones.get(guest.zoneId);
  if (zone) {
    zone.queueCount = Math.max(0, zone.queueCount - 1);
  }

  broadcast(wss, createEvent("removeGuest", { guestId: guest.id }));
  gameState.guests.delete(guest.id);

  const scaledPenalty = calculateScaledPenalty(PENALTIES.BASE_GUEST_LEAVING, difficulty);
  gameState.balance -= scaledPenalty;

  broadcast(wss, createEvent("guestLeft", {
    guestId: guest.id,
    penalty: scaledPenalty,
    message: `Lost $${scaledPenalty} from frustrated guest leaving!`,
  }), (ws) => (ws as any).clientType === "react");
}