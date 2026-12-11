import { useEffect, useRef, useState } from "react";
import { createRealtimeSocket } from "../services/realtime.js";
import { disposeRealtimeSocket } from "../services/socketSession.js";
import { subscribeSocket } from "../services/socketSubscription.js";
export function useClassroomSocket({ scheduleId, onEvent, onException, onUnavailable }) {
  const [socket, setSocket] = useState(null),
    [connected, setConnected] = useState(false);
  const latest = useRef({ onEvent, onException, onUnavailable });
  useEffect(() => {
    latest.current = { onEvent, onException, onUnavailable };
  });
  useEffect(() => {
    if (!scheduleId) return;
    const client = createRealtimeSocket("classroom");
    setSocket(client);
    const unavailable = () => {
      client.classroomReady = false;
      latest.current.onUnavailable?.();
      setConnected(false);
    };
    const stop = subscribeSocket(client, {
      event: "classroom:join",
      payload: { scheduleId },
      statusEvent: "classroom:transport-status",
      accept: (result) => result?.scheduleId === scheduleId,
      onUnavailable: unavailable,
      handleException: (error) => latest.current.onException?.(error),
      onReady: (result) => {
        client.classroomReady = true;
        setConnected(true);
        latest.current.onEvent?.("classroom:resynced", result);
        client.emit("board:snapshot-request", { scheduleId });
      },
    });
    client.on("classroom:ended", (event) => {
      if (event?.scheduleId === scheduleId) {
        stop();
        unavailable();
        latest.current.onEvent?.("classroom:ended", event);
      }
    });
    for (const event of [
      "classroom:participant-joined",
      "classroom:participant-left",
      "classroom:raise-hand",
      "classroom:lower-hand",
      "classroom:permission-changed",
      "classroom:participant-kicked",
      "classroom:started",
      "live-state:changed",
      "breakout:broadcast",
    ]) {
      client.on(event, (payload) => {
        if (payload?.scheduleId === scheduleId)
          latest.current.onEvent?.(event, payload);
      });
    }
    return () => {
      stop();
      latest.current.onUnavailable?.();
      disposeRealtimeSocket(client);
      setSocket(null);
      setConnected(false);
    };
  }, [scheduleId]);
  return { socket, connected };
}
