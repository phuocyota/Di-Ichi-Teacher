import React, { useState } from 'react';
import { accountId } from './useBreakoutSubscriptions.js';
import { formatCountdown } from './useCountdown.js';

export const recordingBlocksBreakout = 'Hãy dừng ghi hình trước khi chia nhóm';
export const breakoutBlocksRecording = 'Không thể ghi hình khi đang chia nhóm';
const skipGroupTranslation = (name) => /^Nhóm (?:[1-9]|1[0-9]|20)$/.test(name) ? undefined : '';

function StudentRow({ student, value, options, onMove, allowUnassigned }) {
  return <div className="live-engagement-row" draggable
    onDragStart={(event) => {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', student.userId);
    }}>
    <span data-i18n-skip>{student.displayName}</span>
    <select aria-label="Chuyển học sinh" value={value} onChange={(event) => onMove(student.userId, event.target.value)}>
      <option value="" disabled={!allowUnassigned}>Phòng chính</option>
      {options.map(({ id, name }) => <option key={id} value={id} data-i18n-skip={skipGroupTranslation(name)}>{name}</option>)}
    </select>
  </div>;
}

function dropStudent(event, onMove, roomId, students) {
  event.preventDefault();
  const userId = event.dataTransfer.getData('text/plain');
  if (students.some((student) => student.userId === userId)) onMove(userId, roomId);
}

function BreakoutSetup({ students, send, busy, recording }) {
  const [names, setNames] = useState(['', '']);
  const [mode, setMode] = useState('auto');
  const [duration, setDuration] = useState('300');
  const [assigned, setAssigned] = useState({});
  const options = names.map((name, index) => ({ id: String(index), name: name.trim() || `Nhóm ${index + 1}` }));
  const assign = (userId, group) => setAssigned((current) => ({ ...current, [userId]: group }));

  const open = (event) => {
    event.preventDefault();
    const rooms = options.map(({ name }) => ({ name }));
    const fields = { rooms, mode };
    if (duration !== '') fields.durationSec = Number(duration);
    if (mode === 'manual') {
      fields.assignments = Object.fromEntries(options.map(({ id }) => [
        id, students.filter(({ userId }) => assigned[userId] === id).map(({ userId }) => userId),
      ]));
    }
    void send('breakout:open', fields);
  };

  return <>
    {recording && <p role="status">{recordingBlocksBreakout}</p>}
    <form onSubmit={open}>
      <fieldset className="live-engagement-form" disabled={busy || recording}>
        <label>Số nhóm<select value={names.length} onChange={(event) => {
          const count = Number(event.target.value);
          setNames((current) => Array.from({ length: count }, (_, index) => current[index] ?? ''));
          setAssigned((current) => Object.fromEntries(Object.entries(current).filter(([, id]) => id !== '' && Number(id) < count)));
        }}>{Array.from({ length: 19 }, (_, index) => <option key={index + 2}>{index + 2}</option>)}</select></label>
        <label>Cách chia nhóm<select value={mode} onChange={(event) => setMode(event.target.value)}>
          <option value="auto">Tự động</option><option value="manual">Thủ công</option>
        </select></label>
        <label>Thời lượng (giây)<input type="number" min="60" max="7200" value={duration} onChange={(event) => setDuration(event.target.value)} /></label>
        <div className="live-breakout-groups">
          {options.map(({ id }, index) => <div key={id}
            onDragOver={mode === 'manual' ? (event) => event.preventDefault() : undefined}
            onDrop={mode === 'manual' ? (event) => dropStudent(event, assign, id, students) : undefined}>
            <label>Tên nhóm <span>{index + 1}</span>
              <input maxLength={40} value={names[index]} placeholder={options[index].name} onChange={(event) => {
                const name = event.target.value;
                setNames((current) => current.map((value, position) => position === index ? name : value));
              }} />
            </label>
            {mode === 'manual' && students.filter(({ userId }) => assigned[userId] === id).map((student) =>
              <p key={student.userId} data-i18n-skip>{student.displayName}</p>)}
          </div>)}
        </div>
        {mode === 'manual' && students.map((student) => <StudentRow key={student.userId} student={student}
          options={options} onMove={assign} value={assigned[student.userId] ?? ''} allowUnassigned />)}
        <button type="submit">Mở nhóm</button>
      </fieldset>
    </form>
  </>;
}

function ActiveBreakout({ students, breakout, send, busy }) {
  const [message, setMessage] = useState('');
  const { rooms, teacherRoomId, helpRequests } = breakout;
  const groupByStudent = new Map(rooms.flatMap(({ id, userIds }) => userIds.map((userId) => [userId, id])));
  const displayName = (userId) => students.find((student) => student.userId === userId)?.displayName ?? userId;
  const move = (userId, roomId) => {
    if (!busy && roomId && groupByStudent.get(userId) !== roomId)
      void send('breakout:move', { userId, roomId });
  };

  return <fieldset className="live-engagement-form" disabled={busy}>
    <div className="live-engagement-actions">
      <button type="button" disabled={teacherRoomId === null} onClick={() => send('breakout:visit', { roomId: null })}>Về phòng chính</button>
      <button type="button" onClick={() => send('breakout:close')}>Kết thúc chia nhóm</button>
    </div>
    <div className="live-breakout-groups">
      {rooms.map(({ id, name, userIds }) => <section key={id}
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => dropStudent(event, move, id, students)}>
        <h3 data-i18n-skip={skipGroupTranslation(name)}>{name}</h3>
        <button type="button" disabled={teacherRoomId === id} onClick={() => send('breakout:visit', { roomId: id })}>
          {teacherRoomId === id ? 'Đang ở nhóm này' : 'Vào nhóm'}
        </button>
        {userIds.map((userId) => <StudentRow key={userId} student={{ userId, displayName: displayName(userId) }}
          value={id} options={rooms} onMove={move} />)}
      </section>)}
    </div>
    {students.some(({ userId }) => !groupByStudent.has(userId)) && <section>
      <h3>Phòng chính</h3>
      {students.filter(({ userId }) => !groupByStudent.has(userId)).map((student) =>
        <StudentRow key={student.userId} student={student} value="" options={rooms} onMove={move} />)}
    </section>}
    <form onSubmit={async (event) => {
      event.preventDefault();
      if (message.trim() && await send('breakout:broadcast', { message: message.trim() })) setMessage('');
    }}>
      <label>Thông báo cho các nhóm<textarea value={message} maxLength={300} required onChange={(event) => setMessage(event.target.value)} /></label>
      <button type="submit" disabled={!message.trim()}>Gửi thông báo</button>
    </form>
    <section>
      <h3>Yêu cầu hỗ trợ</h3>
      {helpRequests.length ? <ul>{helpRequests.map(({ roomId, userId, at }) => <li key={`${roomId}:${userId}:${at}`}>
        <span data-i18n-skip>{rooms.find((room) => room.id === roomId)?.name}</span>
        {' · '}<span data-i18n-skip>{displayName(userId)}</span>
      </li>)}</ul> : <p>Chưa có yêu cầu hỗ trợ</p>}
    </section>
  </fieldset>;
}

export function BreakoutManager({ participants, breakout, ...controls }) {
  const students = participants.flatMap((participant) => {
    const userId = accountId(participant.identity);
    return userId && participant.admissionStatus !== 'removed' ? [{ ...participant, userId }] : [];
  });

  return breakout
    ? <ActiveBreakout students={students} breakout={breakout} {...controls} />
    : <BreakoutSetup students={students} {...controls} />;
}

export function BreakoutStatus({ breakout, seconds, broadcast }) {
  const room = breakout?.rooms.find(({ id }) => id === breakout.teacherRoomId);
  return <div className="live-breakout-status">
    {breakout && <p>
      <span data-i18n-skip={room ? skipGroupTranslation(room.name) : undefined}>{room?.name ?? 'Phòng chính'}</span>
      {breakout.endsAt && <> · <output role="timer">{formatCountdown(seconds)}</output></>}
    </p>}
    {breakout && broadcast && Date.parse(broadcast.at) >= Date.parse(breakout.openedAt) &&
      <p role="status"><strong>Thông báo</strong> <span data-i18n-skip>{broadcast.message}</span></p>}
  </div>;
}
