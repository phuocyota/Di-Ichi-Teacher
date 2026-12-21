import { useEffect, useRef } from 'react';
import { RoomEvent, Track, VideoQuality } from 'livekit-client';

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

// LiveKit only accepts quality changes while the publication is desired.
function applySubscription(publication, desired, quality) {
  if (desired && !publication.isDesired) publication.setSubscribed(true);
  if (publication.isDesired && quality != null && publication.videoQuality !== quality)
    publication.setVideoQuality(quality);
  if (!desired && publication.isDesired) publication.setSubscribed(false);
}

export function useBreakoutSubscriptions(room, breakout, cameraPage = null) {
  const altered = useRef(new Map());
  useEffect(() => {
    const publications = altered.current;
    return () => {
      for (const [publication, original] of publications)
        applySubscription(publication, original.desired, original.quality);
      publications.clear();
    };
  }, [room]);

  useEffect(() => {
    if (!room?.remoteParticipants) return;
    const publications = altered.current;
    const update = (publication, participant) => {
      const allowed = canSeeParticipant(breakout, participant.identity, room.localParticipant?.identity);
      const camera = publication.source === Track.Source.Camera;
      const original = publications.get(publication);
      if (allowed && !(camera && cameraPage)) {
        if (original) {
          applySubscription(publication, original.desired, original.quality);
          publications.delete(publication);
        }
        return;
      }
      const saved = original ?? {
        desired: publication.isDesired,
        quality: camera ? publication.videoQuality ?? VideoQuality.HIGH : undefined,
      };
      publications.set(publication, saved);
      const visible = allowed && cameraPage?.has(participant.identity);
      // Restore opted-out cameras before unsubscribing. Others restore on return to the stage.
      const quality = saved.desired ? undefined : saved.quality;
      applySubscription(publication, visible, visible ? VideoQuality.LOW : quality);
    };
    const scan = () => {
      for (const participant of room.remoteParticipants.values())
        for (const publication of participant.trackPublications.values())
          update(publication, participant);
    };
    scan();
    if (!breakout && !cameraPage) return;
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
  }, [room, breakout, cameraPage]);
}
