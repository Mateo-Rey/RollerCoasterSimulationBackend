import { Guest, Zone } from "../schema";
import { v4 as uuidv4 } from "uuid";

function getRandomZone(zones: Zone[]): string {
  const zoneArray = Array.from(zones).filter(
    (zone) => zone.queueCount < zone.queueCapacity
  );
  if (zoneArray.length == 0) {
    console.log("All zones are full");
    return "Full";
  }
  const randomIndex = Math.floor(Math.random() * zoneArray.length);
  return zoneArray[randomIndex].zoneId;
}

export function addGuest(
  zones: Map<string, Zone>,
  guests: Map<string, Guest>,
  thirdZone: boolean
) {
  const zoneArr = thirdZone
    ? Array.from(zones.values())
    : Array.from(zones.values()).filter((zone) => zone.zoneId != "3");

  const zoneId = getRandomZone(zoneArr);

  const types: Map<string, number> = new Map();
  types.set("kid", 12);
  types.set("teen", 10);
  types.set("adult", 8);
  types.set("senior", 5);

  const i = Math.floor(Math.random() * types.size);
  const guestType = Array.from(types.keys())[i];
  const ticketPrice = Array.from(types.values())[i];

  if (zoneId === "Full") {
    return undefined;
  }

  const uuid = uuidv4();
  const frustrationDuration =
    Math.floor(Math.random() * (i * 5) + 5) + i * 5 + 6;

  const newGuest: Guest = {
    id: uuid,
    timeToFrustration: frustrationDuration,
    zoneId: zoneId,
    inRide: false,
    type: guestType,
    ticketPrice: ticketPrice,
  };

  const zone = zones.get(zoneId);
  if (zone) {
    zone.queueCount += 1;
    guests.set(uuid, newGuest);
    return { guestId: uuid, zoneId: zone.zoneId };
  }
}
