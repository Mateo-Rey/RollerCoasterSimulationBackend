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
  const types = ["kid", "teen", "adult", "senior"]
  const i = Math.floor(Math.random() * types.length)
  const guestType = types[i]
  if (zoneId === "Full") {
    return undefined;
  }

  const uuid = uuidv4();
  const frustrationDuration = Math.floor(Math.random() * (i*5)+5) + (i*5)+6;
  const newGuest: Guest = {
    id: uuid,
    timeToFrustration: frustrationDuration,
    zoneId: zoneId,
    inRide: false,
    type: guestType
  };

  const zone = zones.get(zoneId);
  if (zone) {
    zone.queueCount += 1;
    guests.set(uuid, newGuest);
    return { guestId: uuid, zoneId: zone.zoneId };
  }
}
