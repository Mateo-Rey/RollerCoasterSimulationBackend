import { WebSocket } from "ws";

export function broadcast(
  wss: any,
  data: any,
  filterFn?: (ws: WebSocket) => boolean
) {
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      if (!filterFn || filterFn(client)) {
        client.send(JSON.stringify(data));
      }
    }
  }
}

export function createEvent(eventType: string, data: any, source = { ClientType: "TS_WSS" }) {
  return {
    EventType: eventType,
    EventTimestamp: String(new Date()),
    Source: source,
    Data: data,
  };
}