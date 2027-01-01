let peer = null;
let conn = null;
let isHost = true;
let myRole = 'p1';
let manifestData = { songs: [], characters: [] };

let roomState = {
  song: null,
  difficulty: 'normal',
  p1: { name: 'Player 1', char: 'bf', charSource: 'assets/psychAssets/assets', ready: false },
  p2: { name: '', char: 'dad', charSource: 'assets/psychAssets/assets', ready: false, connected: false }
};

window.addEventListener('DOMContentLoaded', async () => {
  await loadManifest();
  setupUIEvents();
  checkUrlForRoom();
});

async function loadManifest() {
  try {
    const res = await fetch('./manifest.json?t=' + Date.now());
    if (!res.ok) throw new Error('manifest not found');
    manifestData = await res.json();
  } catch (e) {
    manifestData = {
      songs: [
        { name: 'Tutorial', folder: 'tutorial', source: 'assets/psychAssets/assets', modName: 'Psych 0.6.3', difficulties: ['easy', 'normal', 'hard'] },
        { name: 'Bopeebo', folder: 'bopeebo', source: 'assets/psychAssets/assets', modName: 'Psych 0.6.3', difficulties: ['easy', 'normal', 'hard'] },
        { name: 'Fresh', folder: 'fresh', source: 'assets/psychAssets/assets', modName: 'Psych 0.6.3', difficulties: ['easy', 'normal', 'hard'] },
        { name: 'Dadbattle', folder: 'dadbattle', source: 'assets/psychAssets/assets', modName: 'Psych 0.6.3', difficulties: ['easy', 'normal', 'hard'] }
      ],
      characters: [
        { name: 'bf (Psych 0.6.3)', id: 'bf', source: 'assets/psychAssets/assets' },
        { name: 'dad (Psych 0.6.3)', id: 'dad', source: 'assets/psychAssets/assets' },
        { name: 'pico (Psych 0.6.3)', id: 'pico', source: 'assets/psychAssets/assets' }
      ]
    };
  }
  renderSongList(manifestData.songs);
  renderCharacterSelects();
}

function renderSongList(songs) {
  const songListEl = document.getElementById('song-list');
  songListEl.innerHTML = '';

  if (songs.length === 0) {
    songListEl.innerHTML = '<li>曲が見つかりません。assetsフォルダを確認してください。</li>';
    return;
  }

  songs.forEach((song, idx) => {
    const li = document.createElement('li');
    li.innerHTML = `<span>${song.name}</span><span class="mod-tag">${song.modName}</span>`;
    li.onclick = () => selectSong(song, li);

    const isSelected = (!roomState.song && idx === 0) ||
      (roomState.song && roomState.song.folder === song.folder && roomState.song.source === song.source);

    if (isSelected) {
      li.classList.add('selected');
      if (!roomState.song) {
        roomState.song = song;
        updateDifficultyDropdown(song);
      }
    }
    songListEl.appendChild(li);
  });
}

function renderCharacterSelects() {
  const p1Select = document.getElementById('p1-char-select');
  const p2Select = document.getElementById('p2-char-select');

  [p1Select, p2Select].forEach(sel => {
    sel.innerHTML = '';
    manifestData.characters.forEach(c => {
      const opt = document.createElement('option');
      opt.value = JSON.stringify({ id: c.id, source: c.source });
      opt.textContent = c.name;
      sel.appendChild(opt);
    });
  });

  if (manifestData.characters.length > 1) {
    p2Select.selectedIndex = 1;
    const c2 = manifestData.characters[1];
    roomState.p2.char = c2.id;
    roomState.p2.charSource = c2.source;
  }
}
function updateDifficultyDropdown(song) {
  const diffSelect = document.getElementById('difficulty-select');
  const diffs = (song.difficulties && song.difficulties.length > 0) ? song.difficulties : ['easy', 'normal', 'hard'];
  diffSelect.innerHTML = '';
  diffs.forEach(d => {
    const opt = document.createElement('option');
    opt.value = d;
    opt.textContent = d.toUpperCase();
    diffSelect.appendChild(opt);
  });
  if (diffs.includes('hard')) {
    diffSelect.value = 'hard';
    roomState.difficulty = 'hard';
  } else if (diffs.includes('normal')) {
    diffSelect.value = 'normal';
    roomState.difficulty = 'normal';
  } else {
    roomState.difficulty = diffs[0];
  }
}

function checkUrlForRoom() {
  const params = new URLSearchParams(window.location.search);
  const targetRoomId = params.get('room');
  if (targetRoomId) {
    isHost = false;
    myRole = 'p2';
    document.getElementById('create-room-btn').classList.add('hidden');
    document.getElementById('p1-char-select').disabled = true;
    document.getElementById('p2-char-select').disabled = false;
    document.getElementById('difficulty-select').disabled = true;
    document.getElementById('leave-btn').classList.remove('hidden');
    initPeer(targetRoomId);
  }
}

function initPeer(targetHostId = null) {
  peer = new Peer();

  peer.on('open', (myId) => {
    if (isHost) {
      const shareUrl = `${window.location.origin}${window.location.pathname}?room=${myId}`;
      navigator.clipboard.writeText(shareUrl).catch(() => {});
      document.getElementById('connection-status').textContent = 'ホスト待機中 (招待URLコピー済)';
      addChatMessage('システム', `招待リンクをコピーしました！友達に送ってください:\n${shareUrl}`, true);
    } else {
      document.getElementById('connection-status').textContent = 'ホストへ接続中...';
      conn = peer.connect(targetHostId);
      setupConnectionHandlers();
    }
  });

  peer.on('connection', (incomingConn) => {
    if (!isHost || conn) {
      incomingConn.close();
      return;
    }
    conn = incomingConn;
    setupConnectionHandlers();
  });

  peer.on('error', (err) => {
    addChatMessage('システム', `通信エラーが発生しました: ${err.type}`, true);
  });
}

function setupConnectionHandlers() {
  conn.on('open', () => {
    document.getElementById('connection-status').textContent = '対戦相手と接続完了！';
    if (!isHost) {
      sendData({
        type: 'JOIN',
        name: document.getElementById('player-name').value || 'Guest_Player'
      });
    } else {
      document.getElementById('kick-btn').classList.remove('hidden');
    }
  });

  conn.on('data', (data) => handleNetworkData(data));

  conn.on('close', () => {
    addChatMessage('システム', '相手が切断または離脱しました。', true);
    resetOpponent();
  });
}

function sendData(payload) {
  if (conn && conn.open) conn.send(payload);
}
function handleNetworkData(data) {
  switch (data.type) {
    case 'JOIN':
      roomState.p2.connected = true;
      roomState.p2.name = data.name;
      roomState.p1.name = document.getElementById('player-name').value || 'Host_Player';
      addChatMessage('システム', `${data.name} が部屋に参加しました！`, true);
      syncRoomState();
      break;
    case 'SYNC_STATE':
      roomState = data.state;
      updateLobbyUI();
      break;
    case 'UPDATE_PLAYER':
      roomState[data.role] = { ...roomState[data.role], ...data.updates };
      if (isHost) syncRoomState();
      updateLobbyUI();
      checkStartCondition();
      break;
    case 'CHAT':
      addChatMessage(data.sender, data.text);
      break;
    case 'KICK':
      alert('ホストによって部屋からキックされました。');
      leaveRoom();
      break;
    case 'START_GAME':
      startPlayState(roomState, myRole);
      break;
    case 'GAME_SYNC':
      if (window.updateOpponentPlayState) window.updateOpponentPlayState(data);
      break;
    case 'LEAVE_MATCH':
      addChatMessage('システム', '相手が曲から離脱しました。', true);
      returnToLobby();
      break;
  }
}

function syncRoomState() {
  if (isHost) {
    sendData({ type: 'SYNC_STATE', state: roomState });
    updateLobbyUI();
    checkStartCondition();
  }
}

function checkStartCondition() {
  if (!isHost) return;
  const canStartSolo = !roomState.p2.connected && roomState.p1.ready;
  const canStartMulti = roomState.p2.connected && roomState.p1.ready && roomState.p2.ready;
  if (canStartSolo || canStartMulti) {
    sendData({ type: 'START_GAME' });
    startPlayState(roomState, myRole);
  }
}

function setupUIEvents() {
  document.getElementById('create-room-btn').onclick = () => {
    roomState.p1.name = document.getElementById('player-name').value || 'Host';
    initPeer();
  };

  document.getElementById('player-name').oninput = (e) => {
    const val = e.target.value || myRole.toUpperCase();
    roomState[myRole].name = val;
    if (isHost) syncRoomState();
    else sendData({ type: 'UPDATE_PLAYER', role: myRole, updates: { name: val } });
  };

  document.getElementById('ready-btn').onclick = () => {
    const updates = {
      ready: !roomState[myRole].ready,
      name: document.getElementById('player-name').value || myRole.toUpperCase()
    };
    roomState[myRole] = { ...roomState[myRole], ...updates };
    if (isHost) syncRoomState();
    else sendData({ type: 'UPDATE_PLAYER', role: myRole, updates });
  };

  document.getElementById('p1-char-select').onchange = (e) => {
    if (!isHost) return;
    const parsed = JSON.parse(e.target.value);
    roomState.p1.char = parsed.id;
    roomState.p1.charSource = parsed.source;
    syncRoomState();
  };

  document.getElementById('p2-char-select').onchange = (e) => {
    if (isHost) return;
    const parsed = JSON.parse(e.target.value);
    sendData({ type: 'UPDATE_PLAYER', role: 'p2', updates: { char: parsed.id, charSource: parsed.source } });
  };
  document.getElementById('difficulty-select').onchange = (e) => {
    if (!isHost) return;
    roomState.difficulty = e.target.value;
    syncRoomState();
  };

  document.getElementById('song-search').oninput = (e) => {
    const q = e.target.value.toLowerCase();
    const filtered = manifestData.songs.filter(s => s.name.toLowerCase().includes(q) || s.modName.toLowerCase().includes(q));
    renderSongList(filtered);
  };

  document.getElementById('kick-btn').onclick = () => {
    if (isHost && conn) {
      sendData({ type: 'KICK' });
      setTimeout(() => { conn.close(); resetOpponent(); }, 200);
    }
  };

  document.getElementById('leave-btn').onclick = leaveRoom;
  document.getElementById('ingame-leave-btn').onclick = () => {
    sendData({ type: 'LEAVE_MATCH' });
    returnToLobby();
  };

  document.getElementById('back-lobby-btn').onclick = () => {
    document.getElementById('result-screen').classList.remove('active');
    returnToLobby();
  };

  const sendChat = (customText = null) => {
    const input = document.getElementById('chat-input');
    const text = customText || input.value.trim();
    if (!text) return;
    const sender = document.getElementById('player-name').value || myRole;
    addChatMessage(sender, text);
    sendData({ type: 'CHAT', sender, text });
    if (!customText) input.value = '';
  };

  document.getElementById('send-chat-btn').onclick = () => sendChat();
  document.getElementById('chat-input').onkeypress = (e) => { if (e.key === 'Enter') sendChat(); };
  document.querySelectorAll('.qc-btn').forEach(btn => {
    btn.onclick = () => sendChat(btn.dataset.msg);
  });
}

function selectSong(song, liElement) {
  if (!isHost) return;
  document.querySelectorAll('#song-list li').forEach(el => el.classList.remove('selected'));
  liElement.classList.add('selected');
  roomState.song = song;
  updateDifficultyDropdown(song);
  syncRoomState();
}

function updateLobbyUI() {
  document.getElementById('p1-name').textContent = roomState.p1.name;
  document.getElementById('p1-char-select').value = JSON.stringify({ id: roomState.p1.char, source: roomState.p1.charSource });
  const p1Badge = document.getElementById('p1-ready');
  p1Badge.textContent = roomState.p1.ready ? 'READY!' : 'NOT READY';
  p1Badge.className = `ready-badge ${roomState.p1.ready ? 'ready' : ''}`;

  document.getElementById('p2-name').textContent = roomState.p2.connected ? roomState.p2.name : '待機中...';
  document.getElementById('p2-char-select').value = JSON.stringify({ id: roomState.p2.char, source: roomState.p2.charSource });
  const p2Badge = document.getElementById('p2-ready');
  p2Badge.textContent = roomState.p2.ready ? 'READY!' : 'NOT READY';
  p2Badge.className = `ready-badge ${roomState.p2.ready ? 'ready' : ''}`;

  if (roomState.song) {
    document.querySelectorAll('#song-list li').forEach(li => {
      li.classList.toggle('selected', li.querySelector('span').textContent === roomState.song.name);
    });
  }
  document.getElementById('difficulty-select').value = roomState.difficulty;
}

function addChatMessage(sender, text, isSystem = false) {
  const box = document.getElementById('chat-messages');
  const div = document.createElement('div');
  div.className = `chat-msg ${isSystem ? 'system' : ''}`;
  div.textContent = `[${sender}]: ${text}`;
  box.appendChild(div);
  box.scrollTop = box.scrollHeight;
}

function resetOpponent() {
  conn = null;
  roomState.p2 = { name: '', char: 'dad', charSource: 'assets/psychAssets/assets', ready: false, connected: false };
  roomState.p1.ready = false;
  document.getElementById('kick-btn').classList.add('hidden');
  updateLobbyUI();
}

function leaveRoom() {
  if (conn) conn.close();
  window.location.href = window.location.pathname;
}

function returnToLobby() {
  if (window.stopPlayState) window.stopPlayState();
  roomState.p1.ready = false;
  roomState.p2.ready = false;
  document.getElementById('play-screen').classList.remove('active');
  document.getElementById('lobby-screen').classList.add('active');
  if (isHost) syncRoomState();
}
