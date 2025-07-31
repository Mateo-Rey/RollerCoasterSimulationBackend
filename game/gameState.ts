import { Guest, Zone } from '../schema';

export class GameState {
  public balance = 10000000;
  public guestCounter = 0;
  public freezeTimers = false;
  public unrealReady = false;
  public prestige = 0;
  public prestigePoints = 0;
  public moneyMultiplier = 1;
  
  public readonly guests = new Map<string, Guest>();
  public readonly zones = new Map<string, Zone>();
  public readonly prestigeUpgrades = new Map<string, number>();
  public readonly unlockedFeatures = new Set<string>();

  reset(startingBalance: number = 100) {
    this.balance = startingBalance;
    this.guestCounter = 0;
    this.freezeTimers = false;
    this.unrealReady = false;
    this.guests.clear();
  }

  fullReset() {
    this.reset();
    this.prestige = 0;
    this.prestigePoints = 0;
    this.moneyMultiplier = 1;
    this.prestigeUpgrades.clear();
    this.unlockedFeatures.clear();
  }
}

export const gameState = new GameState();