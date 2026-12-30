import { ClassroomWhiteboard } from './ClassroomWhiteboard.jsx';
import { ClassroomLesson } from './ClassroomLesson.jsx';
import './classroom.css';
import { BookOpen, PenLine, Radio, Users, MessageSquare, Sparkles, Timer, Group, X, Video } from 'lucide-react';
import { EndSessionDialog } from './EndSessionDialog.jsx';
import { StudentCameraWindow } from './StudentCameraWindow.jsx';
import { ScreenShareControls } from './ScreenShareControls.jsx';
import { ShareGuide } from './ShareGuide.jsx';
import { usePresentationFocus, useStudentCameras } from './useStudentCameras.js';
import { ClassroomStage } from './ClassroomStage.jsx';
import { ClassroomPanels } from './ClassroomPanels.jsx';
import { ConnectionBanner } from './ConnectionBanner.jsx';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AudioTrack,
  ControlBar,
  LayoutContextProvider,
  RoomAudioRenderer,
  StartAudio,
  useRoomContext,
  useTracks,
} from '@livekit/components-react';
import { RoomEvent, Track } from 'livekit-client';
import { toast } from 'sonner';
import {
  getClassroomErrorMessage,
  getClassroomParticipants,
  kickClassroomParticipant,
  updateClassroomPermissions,
  readmitStudent,
  isFeatureDisabledError,
} from '../../services/classroomApi.js';
import { useLiveState } from '../../classroom-tools/useLiveState.js';
import { ToolsOverlay } from '../../classroom-tools/ToolsOverlay.jsx';
import { ToolsPanel } from '../../classroom-tools/ToolsPanel.jsx';
import { BreakoutManager, BreakoutStatus, breakoutBlocksRecording } from '../../classroom-tools/BreakoutManager.jsx';
import { useBreakoutAutoClose } from '../../classroom-tools/useBreakoutAutoClose.js';
import { canSeeParticipant, useBreakoutSubscriptions } from '../../classroom-tools/useBreakoutSubscriptions.js';
import { EffectsPanel } from '../../classroom-effects/EffectsPanel.jsx';
import { usePublishedCameraEffects } from '../../classroom-effects/useCameraEffects.js';
import { isRecordingLive } from '../../services/recordingApi.js';
import { ClassroomBoard } from './ClassroomBoard.jsx';
import { ParticipantPanel } from './ParticipantPanel.jsx';
import { RecordingButton, RecordingIndicator } from './RecordingControls.jsx';
import { useClassroomRecording } from '../../hooks/useClassroomRecording.js';

const stageSources = [
  { source: Track.Source.Camera, withPlaceholder: true },
  { source: Track.Source.ScreenShare, withPlaceholder: false },
];

const engagementPanels = { effects: 'Hiệu ứng camera', tools: 'Công cụ tương tác', breakout: 'Chia nhóm' };

function BreakoutAudio({ breakout, localIdentity }) {
  const audio = useTracks([Track.Source.Microphone, Track.Source.ScreenShareAudio, Track.Source.Unknown], { onlySubscribed: true });
  return <div hidden>{audio.filter(({ publication, participant }) => (
    !participant.isLocal && publication.kind === Track.Kind.Audio &&
    canSeeParticipant(breakout, participant.identity, localIdentity)
  )).map((track) => <AudioTrack key={track.publication.trackSid} trackRef={track} />)}</div>;
}

export const TeacherClassroomExperience = ({
  joinData,
  effects,
  onLeave,
  onEnded,
  onDeviceError,
}) => {
  const [lessonOpened, setLessonOpened] = useState(false);
  const [showLesson, setShowLesson] = useState(false);
  const [sidePanel, setSidePanel] = useState(null);
  const closePanel = useCallback(() => setSidePanel(null), []);
  const [boardOpen, setBoardOpen] = useState(false);
  const [presenting, setPresenting] = useState(false);
  const closeBoard = useCallback(() => setBoardOpen(false), []);
  const onPresentationChange = useCallback((active) => {
    setPresenting(active);
    setShowLesson(active);
  }, []);
  const removedStudents = useRef(new Set());
  const [readmitting, setReadmitting] = useState('');
  const readmitPending = useRef(false);
  const [participants, setParticipants] = useState([]);
  const [raisedHands, setRaisedHands] = useState(new Set());
  const [saving, setSaving] = useState(new Set());
  const savingRequests = useRef(new Set());
  const [mutingAll, setMutingAll] = useState(false);
  const [kicking, setKicking] = useState(new Set());
  const kickRequests = useRef(new Set());
  const rosterRequest = useRef(0);
  const room = useRoomContext();
  const recording = useClassroomRecording(joinData.scheduleId);
  const loadParticipants = useCallback(async () => {
    const request = ++rosterRequest.current;
    try {
      const result = await getClassroomParticipants(joinData.scheduleId);
      if (request === rosterRequest.current)
        setParticipants(
          result.map((item) =>
            removedStudents.current.has(item.studentId)
              ? { ...item, admissionStatus: 'removed' }
              : item,
          ),
        );
    } catch (error) {
      if (request === rosterRequest.current)
        toast.error('Không thể tải danh sách học sinh', {
          description: getClassroomErrorMessage(error),
        });
    }
  }, [joinData.scheduleId]);
  // Gom nhiều sự kiện vào/ra liên tiếp thành một lần tải lại danh sách.
  const reloadTimer = useRef(undefined);
  const scheduleReload = useCallback(() => {
    if (reloadTimer.current !== undefined) return;
    reloadTimer.current = window.setTimeout(() => {
      reloadTimer.current = undefined;
      void loadParticipants();
    }, 300);
  }, [loadParticipants]);
  useEffect(
    () => () => {
      window.clearTimeout(reloadTimer.current);
      reloadTimer.current = undefined;
    },
    [],
  );
  const onEvent = useCallback(
    (eventName, event) => {
      if (eventName === 'classroom:ended') {
        onEnded?.();
        return;
      }
      if (
        eventName === 'classroom:participant-kicked' &&
        joinData.features?.kickBan
      ) {
        setParticipants((current) =>
          current.map((item) => {
            if (item.identity !== event.identity) return item;
            removedStudents.current.add(item.studentId);
            return { ...item, connected: false, admissionStatus: 'removed' };
          }),
        );
      }
      if (
        eventName === 'classroom:raise-hand' ||
        eventName === 'classroom:lower-hand'
      ) {
        setRaisedHands((current) => {
          const next = new Set(current);
          if (eventName === 'classroom:raise-hand') next.add(event.studentId);
          else next.delete(event.studentId);
          return next;
        });
      }
      if (
        [
          'classroom:resynced',
          'classroom:participant-joined',
          'classroom:participant-left',
          'classroom:participant-kicked',
          'classroom:admission-changed',
        ].includes(eventName)
      )
        scheduleReload();
      if (eventName === 'classroom:permission-changed') {
        setParticipants((current) =>
          current.map((item) =>
            item.identity === event.identity
              ? { ...item, permissions: event.permissions }
              : item,
          ),
        );
      }
    },
    [scheduleReload, onEnded, joinData.features?.kickBan],
  );
  const { socket, connected, features, state, clock, broadcast, busy, error, send } = useLiveState({
    scheduleId: joinData.scheduleId,
    isHost: joinData.isHost,
    onEvent,
  });
  const breakout = features.breakout ? state?.breakout : null;
  const recordingActive = recording.busy || recording.roomRecording || isRecordingLive(recording.recording);
  const breakoutSeconds = useBreakoutAutoClose({ breakout, clock, canClose: connected && features.breakout && joinData.isHost, send });
  const localIdentity = room.localParticipant?.identity;
  const tracks = useTracks(stageSources, { onlySubscribed: false });
  const localCamera = tracks.find(({ participant, source }) => participant?.isLocal && source === Track.Source.Camera)?.publication?.track;
  usePublishedCameraEffects(localCamera, effects);
  const visibleTracks = useMemo(() => breakout
    ? tracks.filter(({ participant }) => canSeeParticipant(breakout, participant?.identity, localIdentity))
    : tracks, [tracks, breakout, localIdentity]);
  const camera = useStudentCameras(visibleTracks, participants, joinData.hostIdentity);
  useBreakoutSubscriptions(room, breakout, camera.cameraPage);
  const sharing = visibleTracks.some(track => track.source === Track.Source.ScreenShare && track.publication?.track);
  const focus = usePresentationFocus(sharing, camera);
  const stageTracks = camera.target ? visibleTracks.filter(({ source, participant }) =>
    source !== Track.Source.Camera || participant.isLocal || (!sharing && camera.cameraPage.has(participant.identity))
  ) : visibleTracks;

  useEffect(() => {
    void loadParticipants();
    // LiveKit báo trực tiếp người vào/ra: cập nhật ngay dòng tương ứng rồi đối soát với backend.
    const setConnected = (identity, value) =>
      setParticipants((current) =>
        current.map((item) =>
          item.identity === identity ? { ...item, connected: value } : item,
        ),
      );
    const connectedHandler = (participant) => {
      if (participant?.identity) setConnected(participant.identity, true);
      scheduleReload();
    };
    const disconnectedHandler = (participant) => {
      if (participant?.identity) setConnected(participant.identity, false);
      scheduleReload();
    };
    const handlers = [
      [RoomEvent.ParticipantConnected, connectedHandler],
      [RoomEvent.ParticipantDisconnected, disconnectedHandler],
      [RoomEvent.Reconnected, scheduleReload],
    ];
    handlers.forEach(([event, handler]) => room.on(event, handler));
    return () => {
      handlers.forEach(([event, handler]) => room.off(event, handler));
      // This is a request counter, not a DOM ref: invalidate outstanding fetches on cleanup.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      rosterRequest.current++;
    };
  }, [loadParticipants, scheduleReload, room]);
  // Chỉ polling dự phòng khi socket lớp học mất kết nối (có thể lỡ sự kiện).
  useEffect(() => {
    if (connected) return undefined;
    const timer = window.setInterval(loadParticipants, 15000);
    return () => window.clearInterval(timer);
  }, [connected, loadParticipants]);

  const kickParticipant = async (participant) => {
    const { identity } = participant;
    if (
      !identity ||
      !participant.connected ||
      kickRequests.current.has(identity)
    )
      return;
    kickRequests.current.add(identity);
    setKicking(new Set(kickRequests.current));
    try {
      const result = await kickClassroomParticipant(
        joinData.scheduleId,
        identity,
      );
      if (result.admissionStatus === 'removed')
        removedStudents.current.add(participant.studentId);
      rosterRequest.current++;
      setParticipants((current) =>
        current.map((item) =>
          item.identity === identity
            ? {
                ...item,
                connected: false,
                admissionStatus: result.admissionStatus,
              }
            : item,
        ),
      );
      setRaisedHands((current) => {
        const next = new Set(current);
        next.delete(participant.studentId);
        return next;
      });
      toast.success(
        result.removed ? 'Đã mời học sinh ra khỏi lớp' : 'Học sinh đã rời lớp',
      );
      await loadParticipants();
    } catch (error) {
      toast.error('Không thể mời học sinh ra khỏi lớp', {
        description: getClassroomErrorMessage(error),
      });
    } finally {
      kickRequests.current.delete(identity);
      setKicking(new Set(kickRequests.current));
    }
  };

  const readmit = async (participant) => {
    if (readmitPending.current) return;
    readmitPending.current = true;
    setReadmitting(participant.studentId);
    try {
      await readmitStudent(joinData.scheduleId, participant.studentId);
      removedStudents.current.delete(participant.studentId);
      setParticipants((current) =>
        current.map((item) =>
          item.studentId === participant.studentId
            ? { ...item, admissionStatus: 'admitted' }
            : item,
        ),
      );
    } catch (error) {
      if (isFeatureDisabledError(error)) toast.info('Chức năng chưa bật');
      else
        toast.error('Không thể cho học sinh vào lại', {
          description: getClassroomErrorMessage(error),
        });
    } finally {
      readmitPending.current = false;
      setReadmitting('');
    }
  };

  const markSaving = (key, active) => {
    if (active) savingRequests.current.add(key);
    else savingRequests.current.delete(key);
    setSaving(new Set(savingRequests.current));
  };

  // Gửi một thay đổi quyền; trả về true khi backend đã lưu.
  const savePermissions = async (participant, patch) => {
    const keys = Object.keys(patch).map(
      (key) => `${participant.studentId}:${key}`,
    );
    if (keys.some((key) => savingRequests.current.has(key))) return false;
    keys.forEach((key) => markSaving(key, true));
    // Bỏ kết quả các lần tải danh sách đang chạy để không đè quyền mới bằng dữ liệu cũ.
    rosterRequest.current++;
    try {
      const result = await updateClassroomPermissions(
        joinData.scheduleId,
        participant.studentId,
        patch,
      );
      rosterRequest.current++;
      setParticipants((current) =>
        current.map((item) =>
          item.studentId === participant.studentId
            ? { ...item, permissions: result.permissions }
            : item,
        ),
      );
      return true;
    } catch (error) {
      toast.error('Không thể cập nhật quyền', {
        description: getClassroomErrorMessage(error),
      });
      return false;
    } finally {
      keys.forEach((key) => markSaving(key, false));
    }
  };

  const changePermission = (participant, key, value) =>
    savePermissions(participant, { [key]: value });

  const grantMic = (participant) =>
    savePermissions(participant, { canUseMic: true });

  const muteAll = async () => {
    const targets = participants.filter(
      (item) =>
        item.identity &&
        item.admissionStatus !== 'removed' &&
        item.permissions?.canUseMic !== false,
    );
    if (!targets.length || mutingAll) return;
    setMutingAll(true);
    try {
      const results = await Promise.all(
        targets.map((item) => savePermissions(item, { canUseMic: false })),
      );
      const done = results.filter(Boolean).length;
      if (done === targets.length) toast.success('Đã tắt mic cả lớp');
      else
        toast.error(`Đã tắt mic ${done}/${targets.length} học sinh`);
    } finally {
      setMutingAll(false);
    }
  };

  const showTools = features.tools && joinData.isHost;
  const showBreakout = features.breakout && joinData.isHost;
  const panelAvailable = {
    effects: effects?.enabled,
    tools: showTools,
    breakout: showBreakout,
  };
  const engagementOpen = Boolean(panelAvailable[sidePanel]);
  const originalPanelOpen = sidePanel === 'participants' || sidePanel === 'chat';
  const togglePanel = (panel) => setSidePanel((current) => current === panel ? null : panel);

  return (
    <LayoutContextProvider>
      <div
        className={`live-classroom flex flex-col bg-slate-950 text-white${focus.focused ? ' live-classroom--focus' : ''}`}
        data-lk-theme="default"
      >
        <ConnectionBanner />
        <header className="live-header flex items-center justify-between gap-4 border-b border-white/10 px-5 py-4">
          <div>
            <p className="live-eyebrow">
              <Radio size={14} aria-hidden="true" /> Lớp học trực tuyến
            </p>
            <h1 className="live-title text-xl font-black">
              {joinData.className || 'Lớp học trực tuyến'}
            </h1>
            <p className="text-xs text-slate-400">
              <span
                className={
                  connected ? 'live-status' : 'live-status live-status--waiting'
                }
              >
                {connected ? 'Đã kết nối' : 'Đang kết nối lại'}
              </span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <RecordingIndicator
              recording={recording.recording}
              roomRecording={recording.roomRecording}
            />
            <RecordingButton
              enabled={recording.enabled}
              canManage={recording.canManage}
              recording={recording.recording}
              hasPublishedTrack={recording.hasPublishedTrack}
              busy={recording.busy}
              startDisabledReason={breakout ? breakoutBlocksRecording : undefined}
              onStart={recording.start}
              onStop={recording.stop}
            />
            {presenting && (
              <span className="live-presentation-badge" role="status">
                Đang trình chiếu
              </span>
            )}
          </div>
        </header>
        <div className="live-room-content flex min-h-0 flex-1">
          <main className="live-main flex min-w-0 flex-1 flex-col">
            {features.breakout && breakout && <BreakoutStatus breakout={breakout} seconds={breakoutSeconds} broadcast={broadcast} />}
            <div
              className={`live-meeting-stage${showLesson ? ' live-meeting-stage--presenting' : ''}`}
            >
              {features.tools && <ToolsOverlay activity={state?.activity} clock={clock} />}
              <div
                id="live-lesson-workspace"
                className="live-lesson-focus"
                hidden={!showLesson}
              >
                {lessonOpened && (
                  <ClassroomLesson
                    socket={socket}
                    connected={connected}
                    joinData={joinData}
                    onPresentationChange={onPresentationChange}
                  />
                )}
              </div>
              <div
                className="live-camera-zone"
                aria-label={showLesson ? 'Video người tham gia' : 'Phòng học'}
              >
                {showLesson && (
                  <p className="live-camera-heading">Người tham gia</p>
                )}
                <ClassroomStage
                  tracks={stageTracks}
                  presentationFocus={focus}
                  socket={socket}
                  scheduleId={joinData.scheduleId}
                  isHost={joinData.isHost}
                  canWrite={joinData.permissions?.canWriteBoard}
                  hostIdentity={joinData.hostIdentity}
                  compact={showLesson}
                />
              </div>
            </div>
            {breakout ? <BreakoutAudio breakout={breakout} localIdentity={localIdentity} /> : <RoomAudioRenderer />}
            <StartAudio label="Bật âm thanh" />
            <ClassroomWhiteboard open={boardOpen} onClose={closeBoard}>
              <ClassroomBoard
                socket={socket}
                scheduleId={joinData.scheduleId}
                isHost={joinData.isHost}
                permissions={joinData.permissions}
              />
            </ClassroomWhiteboard>
          </main>
          <div
            id="live-side-panel"
            className="live-side-panel"
            hidden={!originalPanelOpen && !engagementOpen}
          >
            {engagementOpen ? <section className="live-engagement-panel" aria-label={engagementPanels[sidePanel]}>
              <header><h2>{engagementPanels[sidePanel]}</h2>
                <button type="button" onClick={closePanel} aria-label="Đóng"><X size={18} aria-hidden="true" /></button>
              </header>
              {sidePanel === 'effects' && <EffectsPanel effects={effects} />}
              {sidePanel === 'tools' && <ToolsPanel state={state} send={send} busy={busy} />}
              {sidePanel === 'breakout' && <BreakoutManager participants={participants} breakout={breakout} send={send} busy={busy} recording={recordingActive} />}
              {sidePanel !== 'effects' && error && <p role="alert">{error}</p>}
            </section> : <ClassroomPanels
              visible={originalPanelOpen}
              activeTab={originalPanelOpen ? sidePanel : 'participants'}
              onTabChange={setSidePanel}
              onClose={closePanel}
              participants={
                <ParticipantPanel
                  kickBan={joinData.features?.kickBan}
                  onReadmit={readmit}
                  readmitting={readmitting}
                  participants={participants}
                  raisedHands={raisedHands}
                  saving={saving}
                  onPermission={changePermission}
                  onGrantMic={grantMic}
                  onMuteAll={muteAll}
                  mutingAll={mutingAll}
                  kicking={kicking}
                  onKick={kickParticipant}
                />
              }
            />}
          </div>
        </div>
        <StudentCameraWindow camera={camera} raisedHands={raisedHands} />
        <footer className="live-controls" aria-label="Điều khiển lớp học">
          <div className="live-toolbar-actions">
            <ShareGuide camera={camera}>
              {' '}
              <ControlBar
                variation="verbose"
                controls={{
                  microphone: true,
                  camera: true,
                  screenShare: false,
                  chat: false,
                  settings: true,
                  leave: false,
                }}
                onDeviceError={({ error }) => onDeviceError(error.message)}
              />
              {/* Same feature check as components-core's supportsScreenSharing. */}
              {globalThis.navigator?.mediaDevices?.getDisplayMedia && <ScreenShareControls onDeviceError={onDeviceError} />}
            </ShareGuide>
            <div className="live-meeting-tools" aria-label="Công cụ lớp học">
              <button type="button" className="live-tool-button" aria-pressed={Boolean(camera.target)}
                onClick={() => camera.target ? camera.close() : camera.open(focus.focused)}>
                <Video size={18} aria-hidden="true" /> Camera học sinh
              </button>
              {[
                ['effects', effects?.enabled, Sparkles, 'Hiệu ứng'],
                ['tools', showTools, Timer, 'Công cụ tương tác'],
                ['breakout', showBreakout, Group, 'Chia nhóm'],
              ].map(([panel, visible, Icon, label]) => visible && <button key={panel} type="button" className="live-tool-button"
                aria-expanded={sidePanel === panel} aria-controls="live-side-panel" onClick={() => togglePanel(panel)}>
                <Icon size={18} aria-hidden="true" /> {label}
              </button>)}
              <button
                type="button"
                className="live-tool-button"
                aria-expanded={boardOpen}
                aria-controls="live-whiteboard"
                onClick={() => setBoardOpen(true)}
              >
                <PenLine size={18} aria-hidden="true" /> Bảng trắng
              </button>
              <button
                type="button"
                className="live-tool-button"
                aria-pressed={showLesson}
                onClick={() => {
                  setLessonOpened(true);
                  setShowLesson((value) => !value);
                }}
              >
                <BookOpen size={18} aria-hidden="true" />{' '}
                {showLesson ? 'Ẩn giáo án' : 'Mở giáo án'}
              </button>
            </div>

            <div className="live-panel-controls">
              <button
                type="button"
                className="live-tool-button"
                aria-expanded={sidePanel === 'participants'}
                aria-controls="live-side-panel"
                onClick={() =>
                  setSidePanel((value) =>
                    value === 'participants' ? null : 'participants',
                  )
                }
              >
                <Users size={21} aria-hidden="true" /> Học sinh
              </button>
              <button
                type="button"
                className="live-tool-button"
                aria-expanded={sidePanel === 'chat'}
                aria-controls="live-side-panel"
                onClick={() =>
                  setSidePanel((value) => (value === 'chat' ? null : 'chat'))
                }
              >
                <MessageSquare size={21} aria-hidden="true" /> Trò chuyện
              </button>
            </div>
          </div>
          <div className="live-exit-controls">
            {' '}
            <EndSessionDialog
              scheduleId={joinData.scheduleId}
              enabled={Boolean(joinData.features?.lifecycle && joinData.isHost)}
              onLeave={onLeave}
              onEnded={onEnded}
            />
          </div>
        </footer>
      </div>
    </LayoutContextProvider>
  );
};
