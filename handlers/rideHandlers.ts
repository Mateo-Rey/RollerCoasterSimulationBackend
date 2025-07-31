import { gameState } from '../game/gameState';
import { broadcast, createEvent } from '../helpers/broadcast';

export function handleAddToRide(message: any, wss: any) {
  broadcast(wss, createEvent("addToRide", { guests: message.Data.guests }), 
    (ws) => (ws as any).clientType === "unreal");

  const guestIDs = JSON.parse(message.Data.guests) as string[];
  if (!Array.isArray(guestIDs) || guestIDs.length === 0) {
    console.log("No guest IDs provided for addToRide");
    return;
  }

  // Group guests by zone
  const guestsByZone = new Map();
  for (const guestId of guestIDs) {
    const guest = gameState.guests.get(guestId);
    if (!guest) continue;
    if (!guestsByZone.has(guest.zoneId)) {
      guestsByZone.set(guest.zoneId, []);
    }
    guestsByZone.get(guest.zoneId)!.push(guest);
  }

  for (const [zoneId, zoneGuests] of guestsByZone.entries()) {
    const zone = gameState.zones.get(zoneId);
    if (!zone) continue;

    const availableSlots = zone.rideCapacity - zone.rideCount;
    const guestsToAdd = zoneGuests.slice(0, availableSlots);

    if (guestsToAdd.length < zoneGuests.length) {
      broadcast(wss, createEvent("addToRideError", 
        `Only ${availableSlots} guests could be added to zone ${zone.zoneName}`));
    }

    for (const guest of guestsToAdd) {
      if (!guest.inRide) {
        zone.queueCount = Math.max(0, zone.queueCount - 1);
      }
      guest.inRide = true;
      zone.rideCount += 1;
      gameState.balance += guest.ticketPrice * gameState.moneyMultiplier;
    }
  }
}

export function handleStartRide(message: any, wss: any) {
  const zone = gameState.zones.get(message.Data.zoneId);
  const guestArr = message.Data.guests;
  
  if (zone) {
    zone.isRunning = true;
    console.log("RIDE RUNNING");
    broadcast(wss, createEvent("rideRunning", {
      zoneId: zone.zoneId,
      durationSeconds: zone.rideTime,
      guests: guestArr,
    }));
  } else {
    console.warn(`NO ZONE WITH ID OF ${message.Data}`);
  }
}

export function handleRideEnded(message: any) {
  const zone = gameState.zones.get(message.Data);
  if (!zone) return;

  zone.isRunning = false;
  zone.rideCount = 0;
  
  gameState.guests.forEach((guest, key) => {
    if (guest.zoneId === zone.zoneId && guest.inRide) {
      gameState.guests.delete(key);
    }
  });
}