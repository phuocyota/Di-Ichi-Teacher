import { useEffect, useRef } from 'react';
import { RoomEvent } from 'livekit-client';

const identityPrefix = 'user-';

export function accountId(identity) {
  return identity?.startsWith(identityPrefix) ? identity.slice(identityPrefix.length) : '';
}

export function canSeeParticipant(breakout, identity, localIdentity) {
  if (!breakout || identity === localIdentity) return true;
  const userId = accountId(identity);
  const group = breakout.rooms.find((item) => item.userIds.includes(userId));
  return (group?.id ?? null) === breakout.teacherRoomId;
}

export function useBreakoutSubscriptions(room, breakout) {
  const altered = useRef(new Set());
  useEffect(() => {
    const publications = altered.current;
    return () => {
      for (const publication of publications) publication.setSubscribed(true);
      publications.clear();
    };
  }, [room]);

  useEffect(() => {
    if (!room?.remoteParticipants) return;
    const publications = altered.current;
    const update = (publication, participant) => {
      const allowed = canSeeParticipant(breakout, participant.identity, room.localParticipant?.identity);
      if (allowed && publications.delete(publication)) publication.setSubscribed(true);
      if (!allowed && publication.isDesired) {
        publications.add(publication);
        publication.setSubscribed(false);
      }
    };
    const scan = () => {
      for (const participant of room.remoteParticipants.values())
        for (const publication of participant.trackPublications.values())
          update(publication, participant);
    };
    scan();
    if (!breakout) return;
    const forget = (publication) => publications.delete(publication);
    const forgetParticipant = (participant) => {
      for (const publication of participant.trackPublications.values()) forget(publication);
    };
    room.on(RoomEvent.TrackPublished, update);
    room.on(RoomEvent.TrackUnpublished, forget);
    room.on(RoomEvent.ParticipantDisconnected, forgetParticipant);
    room.on(RoomEvent.Reconnected, scan);
    return () => {
      room.off(RoomEvent.TrackPublished, update);
      room.off(RoomEvent.TrackUnpublished, forget);
      room.off(RoomEvent.ParticipantDisconnected, forgetParticipant);
      room.off(RoomEvent.Reconnected, scan);
    };
  }, [room, breakout]);
}
