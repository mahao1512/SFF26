const express = require('express');
const http = require('http');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { Server } = require('socket.io');
const QRCode = require('qrcode');

const app = express();
app.set('trust proxy', 1); // Support Render, Railway, Fly.io, Nginx reverse proxies
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' },
  maxHttpBufferSize: 2 * 1024 * 1024, // 2MB safety cap (compressed drawings are ~35-60KB)
  pingInterval: 15000,
  pingTimeout: 20000
});

const PORT = process.env.PORT || 3000;
const ALLOWED_AVATARS = new Set(['bee', 'bear', 'bunny', 'cat', 'chick', 'fox', 'frog', 'panda']);
const MAX_STUDENTS_PER_ROOM = 60;
const SUBMISSION_GRACE_MS = 4000; // 4s grace window for auto-submit right as timer hits 0

// In-Memory Store: Map<pin, RoomObject>
const rooms = new Map();

// Serve static assets
app.use(express.static(path.join(__dirname, 'public')));

app.get(['/', '/host'], (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.get(['/join', '/student'], (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'join.html'));
});

/**
 * Auto-detect LAN IPv4 addresses on Host machine, ranking Wi-Fi / physical Ethernet highest
 * and deprioritizing virtual adapters (WSL, Hyper-V, VirtualBox, VMware, Docker).
 */
function getLanInfo() {
  const interfaces = os.networkInterfaces();
  const candidates = [];

  for (const [name, addrs] of Object.entries(interfaces)) {
    if (!addrs) continue;
    for (const addr of addrs) {
      if (addr.family !== 'IPv4' || addr.internal) continue;

      let score = 0;
      const lowerName = name.toLowerCase();

      if (/wi-?fi|wlan|wireless/i.test(lowerName)) score += 60;
      else if (/ethernet|eth\d|en\d/i.test(lowerName)) score += 40;

      if (/vethernet|wsl|virtual|vmware|vbox|docker|hyper-v|tailscale|zerotier|hamachi|bluetooth/i.test(lowerName)) {
        score -= 120;
      }

      if (addr.address.startsWith('192.168.')) score += 45;
      else if (addr.address.startsWith('10.')) score += 30;
      else if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(addr.address)) score += 15;

      candidates.push({
        name,
        address: addr.address,
        score
      });
    }
  }

  candidates.sort((a, b) => b.score - a.score);

  const primaryIp = candidates.length > 0 ? candidates[0].address : '127.0.0.1';
  return {
    port: PORT,
    primaryIp,
    allIps: candidates
  };
}

function getRequestOriginMode(req) {
  const hostHeader = String(req.headers['x-forwarded-host'] || req.get('host') || '')
    .split(',')[0]
    .trim();
  const hostname = hostHeader.replace(/:\d+$/, '').replace(/^\[|\]$/g, '').toLowerCase();
  const isLocalHost =
    !hostname ||
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '::1' ||
    /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[0-1])\.)/.test(hostname);

  if (!isLocalHost) {
    const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https')
      .split(',')[0]
      .trim();
    return {
      mode: 'online',
      publicOrigin: `${proto}://${hostHeader}`
    };
  }
  return { mode: 'lan', publicOrigin: null };
}

app.get('/api/network-info', (req, res) => {
  const originInfo = getRequestOriginMode(req);
  const lan = getLanInfo();
  res.json({
    ...lan,
    mode: originInfo.mode,
    publicOrigin: originInfo.publicOrigin
  });
});

app.get('/api/qr', async (req, res) => {
  const pin = String(req.query.pin || '').trim();
  const requestedIp = String(req.query.ip || '').trim();
  const originInfo = getRequestOriginMode(req);
  const lan = getLanInfo();
  const validIp = lan.allIps.some((item) => item.address === requestedIp)
    ? requestedIp
    : lan.primaryIp;

  const baseUrl =
    originInfo.mode === 'online'
      ? originInfo.publicOrigin
      : `http://${validIp}:${PORT}`;

  const url = `${baseUrl}/join${pin ? `?pin=${encodeURIComponent(pin)}` : ''}`;
  try {
    const dataUrl = await QRCode.toDataURL(url, {
      width: 340,
      margin: 2,
      color: {
        dark: '#2B2118',
        light: '#FFFFFF'
      }
    });
    res.json({ url, dataUrl, ip: validIp, mode: originInfo.mode });
  } catch (err) {
    res.status(500).json({ error: 'Không thể tạo mã QR' });
  }
});

function generateRoomPin() {
  let pin;
  do {
    pin = String(Math.floor(1000 + Math.random() * 9000));
  } while (rooms.has(pin));
  return pin;
}

function serializeStudents(room) {
  return Array.from(room.students.values()).map((s) => ({
    id: s.id,
    name: s.name,
    avatar: s.avatar,
    connected: s.connected,
    hasSubmitted: s.hasSubmitted,
    votedCount: s.votedCount,
    hasFinishedVoting: s.hasFinishedVoting
  }));
}

function serializeSubmissionsForHost(room) {
  return Array.from(room.submissions.values()).map((sub) => ({
    studentId: sub.studentId,
    studentName: sub.studentName,
    avatar: sub.avatar,
    imageData: sub.imageData,
    votes: sub.votes
  }));
}

function getEligibleDeckForStudent(room, studentId) {
  const student = room.students.get(studentId);
  if (!student) return [];

  // Strictly exclude student's own drawing and strip all author info (anonymous voting)
  const deck = [];
  for (const sub of room.submissions.values()) {
    if (sub.studentId === studentId) continue;
    if (student.votedTargetIds.has(sub.studentId)) continue;
    deck.push({
      targetId: sub.studentId,
      imageData: sub.imageData
    });
  }

  // Deterministic-free Fisher-Yates shuffle so each student gets a fresh card order
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

function getTotalEligibleCount(room, studentId) {
  const hasOwn = room.submissions.has(studentId) ? 1 : 0;
  return Math.max(0, room.submissions.size - hasOwn);
}

function computeResults(room) {
  const ranked = Array.from(room.submissions.values())
    .map((sub) => ({
      studentId: sub.studentId,
      studentName: sub.studentName,
      avatar: sub.avatar,
      imageData: sub.imageData,
      votes: sub.votes
    }))
    .sort((a, b) => b.votes - a.votes);

  return {
    top5: ranked.slice(0, 5),
    all: ranked
  };
}

function buildHostState(room) {
  return {
    pin: room.pin,
    question: room.question,
    status: room.status,
    duration: room.duration,
    endTime: room.endTime,
    students: serializeStudents(room),
    submissions: serializeSubmissionsForHost(room),
    results: room.status === 'RESULTS' ? computeResults(room) : null
  };
}

function buildStudentState(room, student) {
  const state = {
    pin: room.pin,
    question: room.question,
    status: room.status,
    duration: room.duration,
    endTime: room.endTime,
    student: {
      id: student.id,
      name: student.name,
      avatar: student.avatar,
      hasSubmitted: student.hasSubmitted,
      votedCount: student.votedCount,
      hasFinishedVoting: student.hasFinishedVoting
    },
    submissionCount: room.submissions.size
  };

  if (room.status === 'VOTING') {
    state.votingDeck = getEligibleDeckForStudent(room, student.id);
    state.totalToVote = getTotalEligibleCount(room, student.id);
  }

  if (room.status === 'RESULTS') {
    const results = computeResults(room);
    const myRankIndex = results.all.findIndex((item) => item.studentId === student.id);
    state.results = {
      top5: results.top5,
      myRank: myRankIndex >= 0 ? myRankIndex + 1 : null,
      myVotes: myRankIndex >= 0 ? results.all[myRankIndex].votes : 0,
      totalSubmissions: results.all.length
    };
  }

  return state;
}

function clearRoomTimer(room) {
  if (room.timerHandle) {
    clearTimeout(room.timerHandle);
    room.timerHandle = null;
  }
}

function transitionToGalleryReview(room) {
  clearRoomTimer(room);
  if (room.status !== 'DRAWING') return;

  room.status = 'GALLERY_REVIEW';
  room.drawingEndedAt = Date.now();
  room.endTime = null;

  io.to(`host:${room.pin}`).emit('host:state', buildHostState(room));
  for (const student of room.students.values()) {
    if (student.connected) {
      io.to(`student:${student.id}`).emit('student:state', buildStudentState(room, student));
    }
  }
}

function verifyHost(pin, hostSecret) {
  const room = rooms.get(String(pin || '').trim());
  if (!room) return { error: 'Phòng không tồn tại hoặc đã đóng.' };
  if (!hostSecret || room.hostSecret !== hostSecret) {
    return { error: 'Không có quyền quản trị phòng này.' };
  }
  return { room };
}

io.on('connection', (socket) => {
  // ---------------- HOST EVENTS ----------------
  socket.on('host:create_room', (payload, cb) => {
    const callback = typeof cb === 'function' ? cb : () => {};
    const question = String(payload?.question || '').trim();
    const duration = Number(payload?.duration);

    if (!question) {
      return callback({ ok: false, error: 'Vui lòng nhập Câu hỏi / Đề bài!' });
    }
    if (!Number.isFinite(duration) || duration < 15 || duration > 900) {
      return callback({ ok: false, error: 'Thời gian phải từ 15 đến 900 giây.' });
    }

    const pin = generateRoomPin();
    const hostSecret = crypto.randomUUID();
    const room = {
      pin,
      question: question.slice(0, 280),
      status: 'LOBBY',
      duration: Math.round(duration),
      endTime: null,
      drawingEndedAt: null,
      hostSocketId: socket.id,
      hostSecret,
      students: new Map(),
      submissions: new Map(),
      timerHandle: null
    };

    rooms.set(pin, room);
    socket.data = { role: 'host', pin };
    socket.join(`host:${pin}`);

    callback({
      ok: true,
      hostSecret,
      state: buildHostState(room),
      network: getLanInfo()
    });
  });

  socket.on('host:reconnect', (payload, cb) => {
    const callback = typeof cb === 'function' ? cb : () => {};
    const { room, error } = verifyHost(payload?.pin, payload?.hostSecret);
    if (error) return callback({ ok: false, error });

    room.hostSocketId = socket.id;
    socket.data = { role: 'host', pin: room.pin };
    socket.join(`host:${room.pin}`);

    callback({
      ok: true,
      state: buildHostState(room),
      network: getLanInfo()
    });
  });

  socket.on('host:start_drawing', (payload, cb) => {
    const callback = typeof cb === 'function' ? cb : () => {};
    const { room, error } = verifyHost(payload?.pin, payload?.hostSecret);
    if (error) return callback({ ok: false, error });
    if (room.status !== 'LOBBY') {
      return callback({ ok: false, error: 'Phòng không ở trạng thái chờ.' });
    }

    clearRoomTimer(room);
    room.status = 'DRAWING';
    room.endTime = Date.now() + room.duration * 1000;
    room.drawingEndedAt = null;

    room.timerHandle = setTimeout(() => {
      transitionToGalleryReview(room);
    }, room.duration * 1000);

    io.to(`host:${room.pin}`).emit('host:state', buildHostState(room));
    for (const student of room.students.values()) {
      if (student.connected) {
        io.to(`student:${student.id}`).emit('student:state', buildStudentState(room, student));
      }
    }

    callback({ ok: true });
  });

  socket.on('host:extend_time', (payload, cb) => {
    const callback = typeof cb === 'function' ? cb : () => {};
    const { room, error } = verifyHost(payload?.pin, payload?.hostSecret);
    if (error) return callback({ ok: false, error });
    if (room.status !== 'DRAWING' || !room.endTime) {
      return callback({ ok: false, error: 'Chỉ có thể thêm giờ khi đang vẽ.' });
    }

    const extra = Math.max(10, Math.min(300, Number(payload?.extraSeconds) || 30));
    room.endTime += extra * 1000;
    const remainingMs = Math.max(1000, room.endTime - Date.now());

    clearRoomTimer(room);
    room.timerHandle = setTimeout(() => {
      transitionToGalleryReview(room);
    }, remainingMs);

    io.to(`host:${room.pin}`).emit('host:state', buildHostState(room));
    io.to(`room:${room.pin}`).emit('room:time_extended', { endTime: room.endTime, extraSeconds: extra });
    callback({ ok: true, endTime: room.endTime });
  });

  socket.on('host:end_drawing', (payload, cb) => {
    const callback = typeof cb === 'function' ? cb : () => {};
    const { room, error } = verifyHost(payload?.pin, payload?.hostSecret);
    if (error) return callback({ ok: false, error });

    transitionToGalleryReview(room);
    callback({ ok: true });
  });

  socket.on('host:start_voting', (payload, cb) => {
    const callback = typeof cb === 'function' ? cb : () => {};
    const { room, error } = verifyHost(payload?.pin, payload?.hostSecret);
    if (error) return callback({ ok: false, error });

    if (room.submissions.size < 2) {
      return callback({
        ok: false,
        error: 'Cần ít nhất 2 bài vẽ để bình chọn (vì học sinh không được tự vote bài mình). Hãy bấm "Xem kết quả ngay" nếu lớp chỉ có 1 bài.'
      });
    }

    room.status = 'VOTING';
    for (const student of room.students.values()) {
      student.votedCount = 0;
      student.votedTargetIds.clear();
      const eligibleCount = getTotalEligibleCount(room, student.id);
      student.hasFinishedVoting = eligibleCount === 0;
    }

    io.to(`host:${room.pin}`).emit('host:state', buildHostState(room));
    for (const student of room.students.values()) {
      if (student.connected) {
        io.to(`student:${student.id}`).emit('student:state', buildStudentState(room, student));
      }
    }

    callback({ ok: true });
  });

  socket.on('host:end_voting', (payload, cb) => {
    const callback = typeof cb === 'function' ? cb : () => {};
    const { room, error } = verifyHost(payload?.pin, payload?.hostSecret);
    if (error) return callback({ ok: false, error });

    clearRoomTimer(room);
    room.status = 'RESULTS';

    io.to(`host:${room.pin}`).emit('host:state', buildHostState(room));
    for (const student of room.students.values()) {
      if (student.connected) {
        io.to(`student:${student.id}`).emit('student:state', buildStudentState(room, student));
      }
    }

    callback({ ok: true });
  });

  socket.on('host:new_round', (payload, cb) => {
    const callback = typeof cb === 'function' ? cb : () => {};
    const { room, error } = verifyHost(payload?.pin, payload?.hostSecret);
    if (error) return callback({ ok: false, error });

    const newQuestion = String(payload?.question || '').trim();
    const newDuration = Number(payload?.duration);
    if (!newQuestion) return callback({ ok: false, error: 'Vui lòng nhập đề bài mới.' });
    if (!Number.isFinite(newDuration) || newDuration < 15 || newDuration > 900) {
      return callback({ ok: false, error: 'Thời gian phải từ 15 đến 900 giây.' });
    }

    clearRoomTimer(room);
    room.question = newQuestion.slice(0, 280);
    room.duration = Math.round(newDuration);
    room.status = 'LOBBY';
    room.endTime = null;
    room.drawingEndedAt = null;
    room.submissions.clear();

    for (const student of room.students.values()) {
      student.hasSubmitted = false;
      student.votedCount = 0;
      student.votedTargetIds.clear();
      student.hasFinishedVoting = false;
    }

    io.to(`host:${room.pin}`).emit('host:state', buildHostState(room));
    for (const student of room.students.values()) {
      if (student.connected) {
        io.to(`student:${student.id}`).emit('student:state', buildStudentState(room, student));
      }
    }

    callback({ ok: true });
  });

  socket.on('host:close_room', (payload, cb) => {
    const callback = typeof cb === 'function' ? cb : () => {};
    const { room, error } = verifyHost(payload?.pin, payload?.hostSecret);
    if (error) return callback({ ok: false, error });

    clearRoomTimer(room);
    io.to(`room:${room.pin}`).emit('room:closed');
    rooms.delete(room.pin);
    callback({ ok: true });
  });

  // ---------------- STUDENT EVENTS ----------------
  socket.on('student:join', (payload, cb) => {
    const callback = typeof cb === 'function' ? cb : () => {};
    const pin = String(payload?.pin || '').trim();
    const name = String(payload?.name || '').trim().slice(0, 24);
    const avatar = ALLOWED_AVATARS.has(payload?.avatar) ? payload.avatar : 'bee';

    const room = rooms.get(pin);
    if (!room) {
      return callback({ ok: false, error: 'Không tìm thấy phòng với mã PIN này!' });
    }
    if (!name) {
      return callback({ ok: false, error: 'Vui lòng nhập tên của em!' });
    }
    if (room.students.size >= MAX_STUDENTS_PER_ROOM) {
      return callback({ ok: false, error: 'Phòng đã đủ sĩ số tối đa (60 học sinh).' });
    }

    const studentId = crypto.randomUUID();
    const student = {
      id: studentId,
      socketId: socket.id,
      name,
      avatar,
      connected: true,
      hasSubmitted: false,
      votedCount: 0,
      votedTargetIds: new Set(),
      hasFinishedVoting: room.status === 'VOTING' ? getTotalEligibleCount(room, studentId) === 0 : false
    };

    room.students.set(studentId, student);
    socket.data = { role: 'student', pin, studentId };
    socket.join(`room:${pin}`);
    socket.join(`student:${studentId}`);

    io.to(`host:${pin}`).emit('host:students_updated', serializeStudents(room));

    callback({
      ok: true,
      studentId,
      state: buildStudentState(room, student)
    });
  });

  socket.on('student:reconnect', (payload, cb) => {
    const callback = typeof cb === 'function' ? cb : () => {};
    const pin = String(payload?.pin || '').trim();
    const studentId = String(payload?.studentId || '').trim();

    const room = rooms.get(pin);
    if (!room) {
      return callback({ ok: false, error: 'Phòng đã kết thúc hoặc không tồn tại.' });
    }
    const student = room.students.get(studentId);
    if (!student) {
      return callback({ ok: false, error: 'Phiên đăng nhập không còn hiệu lực.' });
    }

    student.socketId = socket.id;
    student.connected = true;
    socket.data = { role: 'student', pin, studentId };
    socket.join(`room:${pin}`);
    socket.join(`student:${studentId}`);

    io.to(`host:${pin}`).emit('host:students_updated', serializeStudents(room));

    callback({
      ok: true,
      state: buildStudentState(room, student)
    });
  });

  socket.on('student:submit', (payload, cb) => {
    const callback = typeof cb === 'function' ? cb : () => {};
    const pin = String(payload?.pin || '').trim();
    const studentId = String(payload?.studentId || '').trim();
    const imageData = String(payload?.imageData || '');

    const room = rooms.get(pin);
    if (!room) return callback({ ok: false, error: 'Phòng không tồn tại.' });

    const student = room.students.get(studentId);
    if (!student) return callback({ ok: false, error: 'Không tìm thấy thông tin học sinh.' });

    const withinGrace =
      room.status === 'GALLERY_REVIEW' &&
      room.drawingEndedAt &&
      Date.now() - room.drawingEndedAt <= SUBMISSION_GRACE_MS;

    if (room.status !== 'DRAWING' && !withinGrace) {
      return callback({ ok: false, error: 'Đã hết thời gian nộp bài.' });
    }

    if (!/^data:image\/(jpeg|webp|png);base64,/.test(imageData) || imageData.length > 800 * 1024) {
      return callback({ ok: false, error: 'Dữ liệu hình ảnh không hợp lệ hoặc quá lớn.' });
    }

    const submission = {
      studentId: student.id,
      studentName: student.name,
      avatar: student.avatar,
      imageData,
      votes: 0,
      voters: []
    };

    room.submissions.set(student.id, submission);
    student.hasSubmitted = true;

    io.to(`host:${pin}`).emit('host:submission_added', {
      submission: {
        studentId: submission.studentId,
        studentName: submission.studentName,
        avatar: submission.avatar,
        imageData: submission.imageData,
        votes: 0
      },
      students: serializeStudents(room)
    });

    callback({ ok: true });
  });

  socket.on('student:vote', (payload, cb) => {
    const callback = typeof cb === 'function' ? cb : () => {};
    const pin = String(payload?.pin || '').trim();
    const studentId = String(payload?.studentId || '').trim();
    const targetId = String(payload?.targetId || '').trim();
    const liked = Boolean(payload?.liked);

    const room = rooms.get(pin);
    if (!room || room.status !== 'VOTING') {
      return callback({ ok: false, error: 'Hiện không ở chế độ bình chọn.' });
    }

    const student = room.students.get(studentId);
    if (!student) return callback({ ok: false, error: 'Không tìm thấy học sinh.' });

    // Strict server-side anti-self-vote & anti-duplicate check
    if (targetId === studentId) {
      return callback({ ok: false, error: 'Không thể bình chọn cho bài của chính mình.' });
    }
    const targetSub = room.submissions.get(targetId);
    if (!targetSub) {
      return callback({ ok: false, error: 'Bài vẽ không tồn tại.' });
    }
    if (student.votedTargetIds.has(targetId)) {
      return callback({ ok: false, error: 'Bạn đã bình chọn bài này rồi.' });
    }

    student.votedTargetIds.add(targetId);
    student.votedCount += 1;

    if (liked && !targetSub.voters.includes(studentId)) {
      targetSub.votes += 1;
      targetSub.voters.push(studentId);
    }

    const totalEligible = getTotalEligibleCount(room, studentId);
    if (student.votedCount >= totalEligible) {
      student.hasFinishedVoting = true;
    }

    io.to(`host:${pin}`).emit('host:voting_progress', {
      students: serializeStudents(room),
      totalVotesCast: Array.from(room.submissions.values()).reduce((sum, s) => sum + s.votes, 0)
    });

    callback({
      ok: true,
      votedCount: student.votedCount,
      hasFinishedVoting: student.hasFinishedVoting
    });
  });

  socket.on('disconnect', () => {
    const { role, pin, studentId } = socket.data || {};
    if (role === 'student' && pin && studentId) {
      const room = rooms.get(pin);
      const student = room?.students.get(studentId);
      if (student && student.socketId === socket.id) {
        student.connected = false;
        io.to(`host:${pin}`).emit('host:students_updated', serializeStudents(room));
      }
    }
  });
});

server.listen(PORT, '0.0.0.0', () => {
  const lan = getLanInfo();
  console.log('====================================================');
  console.log('  BEE DRAW & VOTE - CLASSROOM SERVER READY!');
  console.log(`  Host PC  : http://localhost:${PORT}`);
  console.log(`  LAN / QR : http://${lan.primaryIp}:${PORT}`);
  console.log('====================================================');
});
