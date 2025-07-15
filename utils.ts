import { Guest, Zone } from "./schema";
import { v4 as uuidv4 } from "uuid";
function getRandomZone(zones: Map<string, Zone>): string {
  const zoneArray = Array.from(zones.values()).filter(
    (zone) => zone.queueCount < zone.queueCapacity
  );
  if (zoneArray.length == 0) {
    console.log("All zones are full");
    return "Full";
  }
  const randomIndex = Math.floor(Math.random() * zoneArray.length);
  return zoneArray[randomIndex].zoneId;
}

export function addGuest(zones: Map<string, Zone>, guests: Map<string, Guest>) {
  const zoneId = getRandomZone(zones);

  if (zoneId === "Full") {
    return undefined;
  }

  const uuid = uuidv4();
  const frustrationDuration = Math.floor(Math.random() * (80 - 41)) + 40;
  const newGuest: Guest = {
    id: uuid,
    timeToFrustration: Date.now() + frustrationDuration * 1000,
    zoneId: zoneId,
    inRide: false,
  };

  const zone = zones.get(zoneId);
  if (zone) {
    zone.queueCount += 1;
    guests.set(uuid, newGuest);
    return { guestId: uuid, zoneId: zone.zoneId };
  }
}
