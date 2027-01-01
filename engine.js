let animFrameId = null;
let instAudio = null;
let voicesAudio = null;
let chartNotes = [];
let startTime = 0;
let isPlaying = false;
let songScrollSpeed = 2.5;

let myStats = { score: 0, misses: 0, hits: 0, total: 0, combo: 0 };
let oppStats = { score: 0, misses: 0, accuracy: 100, anim: 'idle' };

let p1Character = null;
let p2Character = null;

const KEY_MAP = {
  'ArrowLeft': 0, 'KeyD': 0,
  'ArrowDown': 1, 'KeyF': 1,
  'ArrowUp': 2, 'KeyJ': 2,
  'ArrowRight': 3, 'KeyK': 3
};

const SING_ANIMS = ['singLEFT', 'singDOWN', 'singUP', 'singRIGHT'];
const LANE_COLORS = ['#c24b99', '#00ffff', '#12fa05', '#f9393f'];
const LANE_ARROWS = ['←', '↓', '↑', '→'];

class FNFCharacter {
  constructor(charId, sourcePath, isPlayerSide) {
    this.charId = charId;
    this.sourcePath = sourcePath;
    this.isPlayerSide = isPlayerSide;
    this.image = null;
    this.frames = {};
    this.animations = {};
    this.currentAnim = 'idle';
    this.frameIndex = 0;
    this.lastFrameTime = 0;
    this.holdTimer = 0;
    this.flipX = false;
    this.scale = 0.85;
    this.loaded = false;
  }

  async load() {
    const pathsToTry = [this.sourcePath, 'assets/psychAssets/assets'];
    let charJson = null;
    let activeBase = this.sourcePath;

    for (const base of pathsToTry) {
      try {
        const res = await fetch(`./${base}/characters/${this.charId}.json`);
        if (res.ok) {
          charJson = await res.json();
          activeBase = base;
          break;
        }
      } catch (e) {}
    }

    if (!charJson) return;

    this.flipX = !!charJson.flip_x;
    if (charJson.scale) this.scale = charJson.scale * 0.85;

    (charJson.animations || []).forEach(anim => {
      this.animations[anim.anim] = {
        prefix: anim.name,
        fps: anim.fps || 24,
        loop: !!anim.loop,
        offsets: anim.offsets ||[0,0],
        indices: anim.indices || null
      };
    });

    const imgRelPath = charJson.image;
    let xmlText = null;
    let imgUrl = null;

    for (const base of [activeBase, 'assets/psychAssets/assets']) {
      try {
        const xmlRes = await fetch(`./${base}/images/${imgRelPath}.xml`);
        if (xmlRes.ok) {
          xmlText = await xmlRes.text();
          imgUrl = `./${base}/images/${imgRelPath}.png`;
          break;
        }
      } catch (e) {}
    }

    if (!xmlText || !imgUrl) return;

    this.parseSparrowXML(xmlText);
    this.image = new Image();
    this.image.src = imgUrl;
    await new Promise(resolve => {
      this.image.onload = () => { this.loaded = true; resolve(); };
      this.image.onerror = resolve;
    });
  }

  parseSparrowXML(xmlText) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlText, 'text/xml');
    const subTextures = doc.querySelectorAll('SubTexture');

    subTextures.forEach(node => {
      const fullName = node.getAttribute('name');
      const prefix = fullName.replace(/\d{4}$/, '');
      if (!this.frames[prefix]) this.frames[prefix] = [];

      this.frames[prefix].push({
        x: parseInt(node.getAttribute('x')),
        y: parseInt(node.getAttribute('y')),
        w: parseInt(node.getAttribute('width')),
        h: parseInt(node.getAttribute('height')),
        fx: parseInt(node.getAttribute('frameX') || 0),
        fy: parseInt(node.getAttribute('frameY') || 0)
      });
    });
  }

  playAnim(animName, force = false) {
    if (!this.animations[animName]) {
      if (animName.includes('miss') && this.animations[animName.replace('miss', '')]) {
        animName = animName.replace('miss', '');
      } else {
        return;
      }
    }
    if (this.currentAnim === animName && !force) return;
    this.currentAnim = animName;
    this.frameIndex = 0;
    this.holdTimer = 0;
  }

  update(dt) {
    if (!this.loaded) return;
    const animDef = this.animations[this.currentAnim] || this.animations['idle'];
    if (!animDef) return;

    const frameList = this.frames[animDef.prefix];
    if (!frameList || frameList.length === 0) return;

    this.lastFrameTime += dt;
    if (this.lastFrameTime >= 1000 / animDef.fps) {
      this.lastFrameTime = 0;
      this.frameIndex++;
      if (this.frameIndex >= frameList.length) {
        this.frameIndex = animDef.loop ? 0 : frameList.length - 1;
      }
    }

    if (this.currentAnim !== 'idle') {
      this.holdTimer += dt;
      if (this.holdTimer > 600) this.playAnim('idle');
    }
  }

  draw(ctx, x, y) {
    if (!this.loaded || !this.image) {
      ctx.fillStyle = this.isPlayerSide ? '#00e5ff' : '#ff007f';
      ctx.fillRect(x - 60, y - 220, 120, 220);
      return;
    }

    const animDef = this.animations[this.currentAnim] || this.animations['idle'];
    const frameList = animDef ? this.frames[animDef.prefix] : null;
    if (!frameList || frameList.length === 0) return;

    const frame = frameList[Math.min(this.frameIndex, frameList.length - 1)];
    const offX = animDef.offsets[0] || 0;
    const offY = animDef.offsets[1] || 0;

    ctx.save();
    ctx.translate(x, y);

    const shouldFlip = this.isPlayerSide ? !this.flipX : this.flipX;
    if (shouldFlip) ctx.scale(-1, 1);

    const drawW = frame.w * this.scale;
    const drawH = frame.h * this.scale;
    ctx.drawImage(
      this.image,
      frame.x, frame.y, frame.w, frame.h,
      -drawW / 2 - (frame.fx + offX) * this.scale,
      -drawH - (frame.fy + offY) * this.scale,
      drawW, drawH
    );
    ctx.restore();
  }
}
async function startPlayState(state, role) {
  document.getElementById('lobby-screen').classList.remove('active');
  document.getElementById('result-screen').classList.remove('active');
  document.getElementById('play-screen').classList.add('active');
  document.getElementById('song-title-hud').textContent = `${state.song.name} [${state.difficulty.toUpperCase()}]`;

  myStats = { score: 0, misses: 0, hits: 0, total: 0, combo: 0 };
  oppStats = { score: 0, misses: 0, accuracy: 100, anim: 'idle' };

  const basePath = `./${state.song.source}`;
  const songFolder = state.song.folder;
  const diffSuffix = state.difficulty === 'normal' ? '' : `-${state.difficulty}`;

  const myCharId = role === 'p1' ? state.p1.char : state.p2.char;
  const myCharSrc = role === 'p1' ? state.p1.charSource : state.p2.charSource;
  const oppCharId = role === 'p1' ? state.p2.char : state.p1.char;
  const oppCharSrc = role === 'p1' ? state.p2.charSource : state.p1.charSource;

  p1Character = new FNFCharacter(myCharId, myCharSrc, true);
  p2Character = new FNFCharacter(oppCharId, oppCharSrc, false);
  await Promise.all([p1Character.load(), p2Character.load()]);

  let rawJson = null;
  const chartCandidates = [
    `${basePath}/data/${songFolder}/${songFolder}${diffSuffix}.json`,
    `${basePath}/data/${songFolder}/${songFolder}.json`,
    `${basePath}/data/charts/${songFolder}/${songFolder}${diffSuffix}.json`
  ];

  for (const url of chartCandidates) {
    try {
      const res = await fetch(url);
      if (res.ok) {
        rawJson = await res.json();
        break;
      }
    } catch (e) {}
  }

  if (rawJson) {
    chartNotes = parseUniversalFNFChart(rawJson, role === 'p1');
  } else {
    chartNotes = generateDemoNotes();
  }

  instAudio = new Audio(`${basePath}/songs/${songFolder}/Inst.ogg`);
  voicesAudio = new Audio(`${basePath}/songs/${songFolder}/Voices.ogg`);

  instAudio.onended = () => finishSong();

  isPlaying = true;
  startTime = performance.now();
  let lastLoopTime = performance.now();

  instAudio.play().catch(() => {});
  voicesAudio.play().catch(() => {});

  window.addEventListener('keydown', handleKeyDown);

  function loop(now) {
    if (!isPlaying) return;
    const dt = now - lastLoopTime;
    lastLoopTime = now;
    renderGame(dt);
    animFrameId = requestAnimationFrame(loop);
  }
  animFrameId = requestAnimationFrame(loop);
}

function parseUniversalFNFChart(rawJson, isPlayer1) {
  const songData = rawJson.song ? rawJson.song : rawJson;
  songScrollSpeed = (songData.speed || 2.2) * 0.22;
  const notes = [];

  const sections = songData.notes || [];
  sections.forEach(section => {
    const mustHit = section.mustHitSection !== undefined ? section.mustHitSection : true;
    const secNotes = section.sectionNotes || [];

    secNotes.forEach(n => {
      const strumTime = n[0];
      const rawNoteData = n[1];
      const sustainLength = n[2] || 0;

      if (rawNoteData < 0) return;

      let isMyNote = false;
      if (mustHit) {
        isMyNote = rawNoteData < 4;
      } else {
        isMyNote = rawNoteData >= 4;
      }

      if (!isPlayer1) {
        isMyNote = !isMyNote;
      }

      const lane = rawNoteData % 4;
      notes.push({
        time: strumTime,
        lane: lane,
        sustain: sustainLength,
        isMine: isMyNote,
        hit: false,
        missed: false
      });
    });
  });

  return notes.sort((a, b) => a.time - b.time);
}

function generateDemoNotes() {
  const demo = [];
  for (let i = 1; i <= 60; i++) {
    demo.push({ time: i * 450, lane: i % 4, sustain: 0, isMine: true, hit: false, missed: false });
    demo.push({ time: i * 450, lane: (i + 1) % 4, sustain: 0, isMine: false, hit: false, missed: false });
  }
  return demo;
}

function handleKeyDown(e) {
  if (!isPlaying || !(e.code in KEY_MAP)) return;
  const lane = KEY_MAP[e.code];
  const songPos = getSongPosition();

  const targetNote = chartNotes.find(n =>
    n.isMine && !n.hit && !n.missed && n.lane === lane && Math.abs(n.time - songPos) <= 145
  );

  if (targetNote) {
    targetNote.hit = true;
    const diff = Math.abs(targetNote.time - songPos);
    myStats.score += diff <= 45 ? 350 : (diff <= 90 ? 200 : 100);
    myStats.hits++;
    myStats.total++;
    myStats.combo++;

    if (p1Character) p1Character.playAnim(SING_ANIMS[lane], true);
    syncPlayStats(SING_ANIMS[lane]);
  }
}

function getSongPosition() {
  if (instAudio && !instAudio.paused && instAudio.currentTime > 0) {
    return instAudio.currentTime * 1000;
  }
  return performance.now() - startTime;
}

function renderGame(dt) {
  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');
  const songPos = getSongPosition();
  const isDownscroll = document.getElementById('scroll-select').value === 'downscroll';

  const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
  grad.addColorStop(0, '#1a1a2e');
  grad.addColorStop(1, '#0f0f1a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = '#252538';
  ctx.fillRect(0, 560, canvas.width, 160);

  if (p2Character) {
    p2Character.update(dt);
    p2Character.draw(ctx, 310, 610);
  }
  if (p1Character) {
    p1Character.update(dt);
    p1Character.draw(ctx, 970, 610);
  }

  const strumY = isDownscroll ? 570 : 100;
  for (let i = 0; i < 4; i++) {
    drawArrowSlot(ctx, 110 + i * 85, strumY, i, '#777');
    drawArrowSlot(ctx, 810 + i * 85, strumY, i, LANE_COLORS[i]);
  }

  chartNotes.forEach(note => {
    if (note.hit) return;

    if (!note.isMine && songPos >= note.time) {
      note.hit = true;
      if (p2Character) p2Character.playAnim(SING_ANIMS[note.lane], true);
      return;
    }

    if (note.isMine && !note.missed && songPos - note.time > 160) {
      note.missed = true;
      myStats.misses++;
      myStats.total++;
      myStats.combo = 0;
      myStats.score -= 10;
      if (p1Character) p1Character.playAnim(SING_ANIMS[note.lane] + 'miss', true);
      syncPlayStats('idle');
    }

    const timeDiff = note.time - songPos;
    const y = isDownscroll ? strumY - timeDiff * songScrollSpeed : strumY + timeDiff * songScrollSpeed;

    if (y > -120 && y < 820) {
      const baseX = note.isMine ? 810 : 110;
      const x = baseX + note.lane * 85;

      if (note.sustain > 0) {
        const susHeight = note.sustain * songScrollSpeed;
        ctx.fillStyle = LANE_COLORS[note.lane] + '88';
        const susY = isDownscroll ? y - susHeight : y + 32;
        ctx.fillRect(x + 22, susY, 20, susHeight);
      }

      ctx.fillStyle = LANE_COLORS[note.lane];
      ctx.beginPath();
      ctx.roundRect(x, y, 64, 64, 12);
      ctx.fill();

      ctx.fillStyle = '#fff';
      ctx.font = 'bold 28px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(LANE_ARROWS[note.lane], x + 32, y + 42);
    }
  });

  if (myStats.combo > 2) {
    ctx.fillStyle = '#ffea00';
    ctx.font = 'bold 32px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${myStats.combo} COMBO`, 640, 340);
  }

  const barWidth = 600;
  const barX = (canvas.width - barWidth) / 2;
  const barY = isDownscroll ? 55 : 655;
  const hpRatio = Math.max(0.05, Math.min(0.95, 0.5 + (myStats.score - oppStats.score) / 15000));

  ctx.fillStyle = '#000';
  ctx.fillRect(barX - 4, barY - 4, barWidth + 8, 26);
  ctx.fillStyle = '#ff1744';
  ctx.fillRect(barX, barY, barWidth, 18);
  ctx.fillStyle = '#00e676';
  ctx.fillRect(barX + barWidth * (1 - hpRatio), barY, barWidth * hpRatio, 18);

  updateHudText();
}

function drawArrowSlot(ctx, x, y, lane, color) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(x, y, 64, 64, 12);
  ctx.stroke();

  ctx.fillStyle = color + '55';
  ctx.font = 'bold 26px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(LANE_ARROWS[lane], x + 32, y + 41);
}

function syncPlayStats(animName) {
  const acc = myStats.total > 0 ? Math.round((myStats.hits / myStats.total) * 100) : 100;
  sendData({
    type: 'GAME_SYNC',
    score: myStats.score,
    misses: myStats.misses,
    accuracy: acc,
    anim: animName
  });
}

window.updateOpponentPlayState = (data) => {
  oppStats.score = data.score;
  oppStats.misses = data.misses;
  oppStats.accuracy = data.accuracy;
  if (data.anim && p2Character) {
    p2Character.playAnim(data.anim, true);
  }
};

function updateHudText() {
  const myAcc = myStats.total > 0 ? Math.round((myStats.hits / myStats.total) * 100) : 100;
  document.getElementById('p1-stats').textContent = `YOU | Score: ${myStats.score} | Misses: ${myStats.misses} | ${myAcc}%`;
  document.getElementById('p2-stats').textContent = `OPP | Score: ${oppStats.score} | Misses: ${oppStats.misses} | ${oppStats.accuracy}%`;
}

function finishSong() {
  const myAcc = myStats.total > 0 ? Math.round((myStats.hits / myStats.total) * 100) : 100;
  window.stopPlayState();

  document.getElementById('play-screen').classList.remove('active');
  document.getElementById('result-screen').classList.add('active');

  document.getElementById('res-my-score').textContent = `Score: ${myStats.score}`;
  document.getElementById('res-my-acc').textContent = `Accuracy: ${myAcc}%`;
  document.getElementById('res-my-miss').textContent = `Misses: ${myStats.misses}`;

  document.getElementById('res-opp-score').textContent = `Score: ${oppStats.score}`;
  document.getElementById('res-opp-acc').textContent = `Accuracy: ${oppStats.accuracy}%`;
  document.getElementById('res-opp-miss').textContent = `Misses: ${oppStats.misses}`;
}

window.stopPlayState = () => {
  isPlaying = false;
  cancelAnimationFrame(animFrameId);
  window.removeEventListener('keydown', handleKeyDown);
  if (instAudio) { instAudio.pause(); instAudio = null; }
  if (voicesAudio) { voicesAudio = null; }
};
