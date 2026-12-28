// audio.js — 가족 카드방 효과음 (Web Audio API 합성 · 외부 MP3 없음 · 네트워크 실패 없음)
// 패 치기·짝·쪽/따닥/쓸·뻑·보너스·고/스톱·승리 팡파레를 코드로 직접 합성하고,
// Android 진동(navigator.vibrate)으로 타격감을 더한다. 음소거 여부는 localStorage에 저장.

const MUTE_KEY = 'fcr_sound_muted_v1';
let ac = null;
let master = null;
let noiseBuf = null;
let muted = false;
try { muted = typeof localStorage !== 'undefined' && localStorage.getItem(MUTE_KEY) === '1'; } catch (e) { /* ignore */ }

function ensureCtx() {
  if (ac) return ac;
  const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
  if (!AC) return null;
  try {
    ac = new AC();
    master = ac.createGain();
    master.gain.value = 0.85;
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 24;
    comp.ratio.value = 8;
    comp.attack.value = 0.002;
    comp.release.value = 0.18;
    master.connect(comp);
    comp.connect(ac.destination);
  } catch (e) {
    ac = null;
    master = null;
  }
  return ac;
}

export function unlock() {
  const c = ensureCtx();
  if (c && c.state === 'suspended') {
    try { c.resume().catch(() => {}); } catch (e) { /* ignore */ }
  }
}

export function isMuted() { return muted; }

export function setMuted(v) {
  muted = !!v;
  try { localStorage.setItem(MUTE_KEY, muted ? '1' : '0'); } catch (e) { /* ignore */ }
  return muted;
}

export function toggleMuted() {
  setMuted(!muted);
  if (!muted) unlock();
  else stopSpeak();
  return muted;
}

// ---------- 한국어 짧은 외침 (브라우저 내장 speechSynthesis · 음소거 설정 공유 · 외부 파일 없음) ----------
let koVoice = null;
function pickKoVoice() {
  try {
    const synth = window.speechSynthesis;
    if (!synth) return;
    const vs = synth.getVoices() || [];
    koVoice = vs.find((v) => /^ko/i.test(v.lang)) || null;
  } catch (e) { /* ignore */ }
}
try {
  if (typeof window !== 'undefined' && window.speechSynthesis) {
    pickKoVoice();
    if (window.speechSynthesis.addEventListener) window.speechSynthesis.addEventListener('voiceschanged', pickKoVoice);
  }
} catch (e) { /* ignore */ }

export function speak(text, opts = {}) {
  if (muted) return false;
  try {
    if (typeof window === 'undefined' || !window.speechSynthesis || typeof window.SpeechSynthesisUtterance === 'undefined') return false;
    const synth = window.speechSynthesis;
    const u = new window.SpeechSynthesisUtterance(String(text || ''));
    u.lang = 'ko-KR';
    if (!koVoice) pickKoVoice();
    if (koVoice) u.voice = koVoice;
    u.rate = opts.rate != null ? opts.rate : 1.16;   // 살짝 신나게 (1.12~1.2)
    u.pitch = opts.pitch != null ? opts.pitch : 1.08;
    u.volume = opts.volume != null ? opts.volume : 1;
    try { synth.cancel(); } catch (e) { /* ignore */ } // 밀린 외침을 비워 바로 나오게
    synth.speak(u);
    return true;
  } catch (e) { return false; }
}

export function stopSpeak() {
  try { if (typeof window !== 'undefined' && window.speechSynthesis) window.speechSynthesis.cancel(); } catch (e) { /* ignore */ }
}

function noise() {
  if (noiseBuf) return noiseBuf;
  const c = ac;
  const len = Math.floor(c.sampleRate * 0.4);
  noiseBuf = c.createBuffer(1, len, c.sampleRate);
  const data = noiseBuf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  return noiseBuf;
}

// 짧은 톤 (주파수 슬라이드 가능)
function tone(t, o) {
  const c = ac;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = o.type || 'sine';
  osc.frequency.setValueAtTime(o.f0, t);
  if (o.f1 && o.f1 !== o.f0) {
    if (o.expo) osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.f1), t + (o.slide || o.dur));
    else osc.frequency.linearRampToValueAtTime(o.f1, t + (o.slide || o.dur));
  }
  const peak = o.gain ?? 0.3;
  const a = o.attack ?? 0.002;
  const d = o.dur ?? 0.08;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  osc.connect(g);
  g.connect(master);
  osc.start(t);
  osc.stop(t + a + d + 0.04);
}

// 필터를 적용한 노이즈 버스트 (패 스냅·바람 소리)
function burst(t, o) {
  const c = ac;
  const src = c.createBufferSource();
  src.buffer = noise();
  const f = c.createBiquadFilter();
  f.type = o.ft || 'bandpass';
  f.frequency.setValueAtTime(o.f0, t);
  if (o.f1) f.frequency.exponentialRampToValueAtTime(Math.max(20, o.f1), t + (o.dur ?? 0.05));
  f.Q.value = o.q ?? 1;
  const g = c.createGain();
  const peak = o.gain ?? 0.3;
  const a = o.attack ?? 0.001;
  const d = o.dur ?? 0.05;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  src.connect(f);
  f.connect(g);
  g.connect(master);
  src.start(t, Math.random() * 0.1);
  src.stop(t + a + d + 0.04);
}

const SOUNDS = {
  // 패 치기: 플라스틱 화투 '짝!' — 크고 또렷한 한 번의 크랙 (고스톱 카드 낼 때)
  slap(t) {
    burst(t, { ft: 'highpass', f0: 2600, dur: 0.05, gain: 0.62 });                       // 날카로운 고역 크랙
    burst(t, { ft: 'bandpass', f0: 2100, q: 1.4, dur: 0.07, gain: 0.72 });                // 플라스틱 몸통 '짝' 공명
    tone(t, { type: 'triangle', f0: 900, f1: 320, expo: true, slide: 0.03, dur: 0.055, gain: 0.42 }); // 딱딱한 클릭
    tone(t, { type: 'sine', f0: 135, f1: 58, expo: true, slide: 0.09, dur: 0.13, gain: 0.6, attack: 0.003 }); // 짧고 묵직한 쿵
  },
  // 뒤집기: 패 치기보다 가볍고 밝은 스냅
  flip(t) {
    burst(t, { ft: 'bandpass', f0: 3200, q: 1.1, dur: 0.03, gain: 0.34 });
    tone(t, { type: 'triangle', f0: 1500, f1: 700, expo: true, slide: 0.025, dur: 0.03, gain: 0.18 });
    tone(t, { type: 'sine', f0: 95, f1: 60, expo: true, slide: 0.06, dur: 0.08, gain: 0.24, attack: 0.004 });
  },
  // 짝 맞음: 또렷한 두 번 '톡톡' + 밝은 나무 팝
  match(t) {
    for (const k of [0, 1]) {
      const tt = t + k * 0.055;
      burst(tt, { ft: 'bandpass', f0: k ? 3000 : 1800, q: 1.2, dur: 0.032, gain: k ? 0.45 : 0.4 });
      tone(tt, { type: 'triangle', f0: k ? 1350 : 900, f1: k ? 520 : 320, expo: true, slide: 0.04, dur: 0.05, gain: k ? 0.4 : 0.34 });
      if (k) tone(tt, { type: 'sine', f0: 145, f1: 70, expo: true, slide: 0.08, dur: 0.1, gain: 0.42, attack: 0.004 });
    }
  },
  // 쪽·따닥·쓸: 통통 튀는 상승 4연음 + 시작 타격
  special(t) {
    burst(t, { ft: 'bandpass', f0: 1500, q: 0.8, dur: 0.05, gain: 0.42 });
    tone(t, { type: 'sine', f0: 190, f1: 75, expo: true, slide: 0.1, dur: 0.13, gain: 0.5, attack: 0.004 });
    const notes = [784, 988, 1175, 1568];
    notes.forEach((f, i) => {
      const tt = t + 0.05 + i * 0.055;
      tone(tt, { type: 'triangle', f0: f, dur: 0.12, gain: 0.22 });
      tone(tt, { type: 'sine', f0: f * 2, dur: 0.1, gain: 0.1 });
    });
  },
  // 뻑: 묵직한 '꽝/텅' 울림 + 낮은 쿵
  ppeok(t) {
    tone(t, { type: 'sine', f0: 160, f1: 36, expo: true, slide: 0.3, dur: 0.4, gain: 0.9, attack: 0.004 });
    burst(t, { ft: 'lowpass', f0: 700, f1: 180, dur: 0.16, gain: 0.5 });
    const ring = [185, 277, 392, 554];
    ring.forEach((f, i) => {
      tone(t + 0.01, { type: i % 2 ? 'triangle' : 'sine', f0: f, f1: f * 0.985, dur: 0.5, gain: 0.16 / (1 + i * 0.35), attack: 0.005 });
    });
    burst(t + 0.02, { ft: 'bandpass', f0: 900, q: 0.7, dur: 0.09, gain: 0.3 });
  },
  // 보너스 쌍피: 반짝이는 동전/차임
  bonus(t) {
    const notes = [1568, 2093, 2637, 3136, 2637];
    notes.forEach((f, i) => {
      const tt = t + i * 0.035;
      tone(tt, { type: 'sine', f0: f, dur: 0.18, gain: 0.16 });
      tone(tt, { type: 'triangle', f0: f * 1.5, dur: 0.1, gain: 0.05 });
    });
    burst(t, { ft: 'highpass', f0: 6500, dur: 0.03, gain: 0.12 });
  },
  // 고 / 스톱 등장·먹을 패 고르기: 또렷한 종소리 두 번
  prompt(t) {
    tone(t, { type: 'triangle', f0: 880, dur: 0.12, gain: 0.26 });
    tone(t, { type: 'sine', f0: 1760, dur: 0.1, gain: 0.1 });
    tone(t + 0.09, { type: 'triangle', f0: 1108.7, dur: 0.2, gain: 0.28 });
    tone(t + 0.09, { type: 'sine', f0: 2217.5, dur: 0.14, gain: 0.09 });
  },
  // 고! — 단호한 탭 + 상승 두 음
  go(t) {
    burst(t, { ft: 'bandpass', f0: 2000, q: 1, dur: 0.03, gain: 0.4 });
    tone(t, { type: 'triangle', f0: 660, dur: 0.09, gain: 0.3 });
    tone(t + 0.07, { type: 'triangle', f0: 990, dur: 0.16, gain: 0.32 });
    tone(t, { type: 'sine', f0: 170, f1: 80, expo: true, slide: 0.08, dur: 0.1, gain: 0.42, attack: 0.004 });
  },
  stop(t) { SOUNDS.go(t); },
  // 스톱·3뻑·대통령 승리 팡파레: 상승 아르페지오 + 마지막 화음
  win(t) {
    const seq = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    seq.forEach((f, i) => {
      const tt = t + i * 0.075;
      tone(tt, { type: 'triangle', f0: f, dur: 0.24, gain: 0.3 });
      tone(tt, { type: 'sine', f0: f * 2, dur: 0.18, gain: 0.1 });
    });
    const tc = t + seq.length * 0.075 + 0.02;
    [1046.5, 1318.5, 1568, 2093].forEach((f, i) => {
      tone(tc, { type: 'triangle', f0: f, dur: 0.7, gain: 0.18 - i * 0.02, attack: 0.01 });
      tone(tc, { type: 'sine', f0: f / 2 > 200 ? f / 2 : f, dur: 0.7, gain: 0.08 });
    });
    tone(tc, { type: 'sine', f0: 150, f1: 55, expo: true, slide: 0.2, dur: 0.35, gain: 0.5, attack: 0.005 });
    burst(tc, { ft: 'highpass', f0: 6000, dur: 0.03, gain: 0.14 });
  },
  // 나가리: 내려가는 두 음
  naga(t) {
    tone(t, { type: 'triangle', f0: 440, f1: 392, dur: 0.18, gain: 0.24 });
    tone(t + 0.16, { type: 'triangle', f0: 330, f1: 262, dur: 0.32, gain: 0.26 });
  },
  // ---------- 공통 UI·전체 게임 효과음 ----------
  // 버튼 탭: 짧고 부드러운 클릭
  tap(t) {
    tone(t, { type: 'triangle', f0: 1250, f1: 820, expo: true, slide: 0.02, dur: 0.025, gain: 0.12 });
    burst(t, { ft: 'highpass', f0: 3500, dur: 0.01, gain: 0.06 });
  },
  // 동전 '칫칫' — 송금·은행 지급/회수
  coin(t) {
    for (const [k, f] of [[0, 2637], [1, 3520]]) {
      const tt = t + k * 0.055;
      tone(tt, { type: 'sine', f0: f, dur: 0.16, gain: 0.2 });
      tone(tt, { type: 'triangle', f0: f * 1.48, dur: 0.08, gain: 0.07 });
      burst(tt, { ft: 'highpass', f0: 6000, dur: 0.015, gain: 0.08 });
    }
  },
  // 칩 '짝짝' — 베팅·콜·레이즈
  chip(t) {
    for (const [k, g] of [[0, 0.34], [0.055, 0.28]]) {
      const tt = t + k;
      burst(tt, { ft: 'bandpass', f0: 2100, q: 1.3, dur: 0.022, gain: g });
      tone(tt, { type: 'triangle', f0: 980, f1: 380, expo: true, slide: 0.03, dur: 0.035, gain: g * 0.8 });
    }
    tone(t + 0.03, { type: 'sine', f0: 110, f1: 65, expo: true, slide: 0.05, dur: 0.07, gain: 0.22, attack: 0.004 });
  },
  // 승리 코인 샤워(팟 획득·큰 승리): 동전 쏟아짐 + 짧은 상승 팡파레
  coinrain(t) {
    for (let i = 0; i < 6; i++) {
      const tt = t + i * 0.045;
      tone(tt, { type: 'sine', f0: 2200 + (i % 3) * 440, dur: 0.14, gain: 0.13 });
      tone(tt, { type: 'triangle', f0: 3300 + (i % 2) * 660, dur: 0.08, gain: 0.05 });
    }
    [659.25, 830.61, 987.77, 1318.5].forEach((f, i) => tone(t + 0.06 + i * 0.07, { type: 'triangle', f0: f, dur: 0.22, gain: 0.24 }));
  },
  // 실패·버스트·틀린 짝: 낮게 꺼지는 부저
  wrong(t) {
    tone(t, { type: 'sawtooth', f0: 220, f1: 110, expo: true, slide: 0.16, dur: 0.2, gain: 0.13 });
    tone(t, { type: 'sine', f0: 110, f1: 62, expo: true, slide: 0.16, dur: 0.2, gain: 0.5 });
    burst(t, { ft: 'lowpass', f0: 500, dur: 0.08, gain: 0.2 });
  },
  // 카드 섞기
  shuffle(t) {
    for (let i = 0; i < 5; i++) burst(t + i * 0.045, { ft: 'bandpass', f0: 1400 + (i % 2) * 900, q: 0.8, dur: 0.035, gain: 0.2 });
  },
  // 카드 뽑기: 부드러운 슥
  draw(t) {
    burst(t, { ft: 'bandpass', f0: 900, f1: 2600, q: 0.7, dur: 0.07, gain: 0.28 });
    tone(t, { type: 'sine', f0: 320, f1: 520, expo: true, slide: 0.06, dur: 0.08, gain: 0.09 });
  },
  // 공격 카드(2·A·조커): 묵직한 타격
  attack(t) {
    SOUNDS.slap(t);
    tone(t, { type: 'square', f0: 330, f1: 165, expo: true, slide: 0.08, dur: 0.1, gain: 0.09 });
    tone(t + 0.05, { type: 'square', f0: 415, f1: 208, expo: true, slide: 0.08, dur: 0.1, gain: 0.08 });
  },
  // 원카드!/잡기 경고: 또로롱
  alert(t) {
    for (const [k, f] of [[0, 1318.5], [1, 1568], [2, 1976]]) {
      const tt = t + k * 0.07;
      tone(tt, { type: 'triangle', f0: f, dur: 0.16, gain: 0.24 });
      tone(tt, { type: 'sine', f0: f * 2, dur: 0.1, gain: 0.07 });
    }
  },
  // 조커/도둑: 드라마틱한 두 음 (뿌-웅)
  joker(t) {
    tone(t, { type: 'sawtooth', f0: 392, f1: 294, dur: 0.22, gain: 0.14 });
    tone(t + 0.01, { type: 'square', f0: 196, f1: 147, dur: 0.24, gain: 0.09 });
    tone(t + 0.2, { type: 'triangle', f0: 262, f1: 196, dur: 0.35, gain: 0.28 });
    tone(t, { type: 'sine', f0: 120, f1: 55, expo: true, slide: 0.25, dur: 0.3, gain: 0.55, attack: 0.004 });
    burst(t, { ft: 'lowpass', f0: 800, f1: 200, dur: 0.18, gain: 0.36 });
  },
  // 연승·콤보: 음이 한 칸씩 올라가는 상승 차임 (param = 단계)
  streak(t, k = 0) {
    const scale = [523.25, 587.33, 659.25, 783.99, 880, 987.77, 1046.5, 1174.66, 1318.5, 1568];
    const idx = Math.max(0, Math.min(scale.length - 1, Math.round(Number(k) || 0)));
    const f = scale[idx];
    tone(t, { type: 'triangle', f0: f, dur: 0.16, gain: 0.26 });
    tone(t, { type: 'triangle', f0: f * 1.5, dur: 0.14, gain: 0.13 });
    tone(t, { type: 'sine', f0: f * 2, dur: 0.12, gain: 0.08 });
    burst(t, { ft: 'highpass', f0: 5000, dur: 0.02, gain: 0.05 });
  },
  // 다이/폴드: 빠지는 바람 소리
  fold(t) {
    burst(t, { ft: 'bandpass', f0: 1300, f1: 260, q: 0.8, dur: 0.14, gain: 0.26 });
    tone(t, { type: 'sine', f0: 300, f1: 140, expo: true, slide: 0.14, dur: 0.16, gain: 0.14 });
  },
  // 카드 한 장 딜: 톡톡
  deal(t) {
    SOUNDS.slap(t);
    SOUNDS.flip(t + 0.075);
  },
  // 짝 맞음 딩 (맑은 종소리 한 방)
  ding(t, k = 0) {
    const f = [880, 987.77, 1046.5, 1174.66, 1318.5][Math.max(0, Math.min(4, Math.round(Number(k) || 0)))];
    tone(t, { type: 'triangle', f0: f, dur: 0.2, gain: 0.28 });
    tone(t, { type: 'sine', f0: f * 2, dur: 0.14, gain: 0.09 });
    tone(t, { type: 'sine', f0: f * 0.5, dur: 0.12, gain: 0.1 });
  },
  // 비상 알림 (청단·홍단·초단·고도리·광비상): 긴장감 도는 사이렌 + 또렷한 핑
  bisang(t) {
    tone(t, { type: 'sawtooth', f0: 520, f1: 880, slide: 0.13, dur: 0.14, gain: 0.15 });
    tone(t, { type: 'square', f0: 260, f1: 440, slide: 0.13, dur: 0.14, gain: 0.06 });
    tone(t + 0.16, { type: 'sawtooth', f0: 660, f1: 1100, slide: 0.13, dur: 0.14, gain: 0.14 });
    tone(t + 0.34, { type: 'triangle', f0: 1568, dur: 0.22, gain: 0.26 });
    tone(t + 0.34, { type: 'sine', f0: 3136, dur: 0.16, gain: 0.08 });
    burst(t + 0.34, { ft: 'highpass', f0: 6000, dur: 0.03, gain: 0.1 });
  },
  // 보너스 패로 남의 피를 뺏어오기: 살짝 훑고 채가는 스윽 + 통통 튀는 톡
  steal(t) {
    burst(t, { ft: 'bandpass', f0: 900, f1: 3200, q: 0.8, dur: 0.09, gain: 0.3 });
    tone(t + 0.06, { type: 'triangle', f0: 620, f1: 1240, expo: true, slide: 0.05, dur: 0.07, gain: 0.26 });
    tone(t + 0.06, { type: 'sine', f0: 180, f1: 90, expo: true, slide: 0.07, dur: 0.09, gain: 0.3, attack: 0.004 });
  },
  // 오목 돌 놓기: 나무 바둑판에 '딱' — 짧고 또렷한 클릭 + 낮은 울림
  stone(t) {
    burst(t, { ft: 'bandpass', f0: 1500, q: 1.4, dur: 0.028, gain: 0.46 });
    burst(t, { ft: 'lowpass', f0: 700, dur: 0.05, gain: 0.22 });
    tone(t, { type: 'triangle', f0: 720, f1: 240, expo: true, slide: 0.03, dur: 0.05, gain: 0.34 });
    tone(t, { type: 'sine', f0: 190, f1: 95, expo: true, slide: 0.06, dur: 0.09, gain: 0.35, attack: 0.003 });
  },
  // 세균전 감염 팝: 통통 튀는 상승 팝
  pop(t) {
    tone(t, { type: 'sine', f0: 320, f1: 980, expo: true, slide: 0.07, dur: 0.08, gain: 0.3, attack: 0.003 });
    tone(t + 0.05, { type: 'triangle', f0: 980, f1: 620, expo: true, slide: 0.05, dur: 0.06, gain: 0.12 });
    burst(t, { ft: 'highpass', f0: 4200, dur: 0.018, gain: 0.1 });
  },
  // fcr-v7 채팅·이모티콘 말풍선 팝: 아주 가볍게 톡 튀는 한 음 (게임 효과음을 가리지 않음)
  chatpop(t) {
    tone(t, { type: 'sine', f0: 620, f1: 1040, expo: true, slide: 0.05, dur: 0.07, gain: 0.16, attack: 0.002 });
    tone(t + 0.03, { type: 'triangle', f0: 1240, f1: 940, expo: true, slide: 0.04, dur: 0.05, gain: 0.06 });
  },
  // 짝맞추기 틀림: 부드러운 내려가는 '부-웁' (아프지 않은 신호)
  hoof(t) {
    for(const gap of [0,.085]){
      burst(t+gap,{ft:'bandpass',f0:650,q:.9,dur:.04,gain:.12});
      tone(t+gap,{type:'triangle',f0:145,f1:55,expo:true,slide:.06,dur:.075,gain:.19,attack:.002});
    }
  },
  pulse(t) {
    for (const gap of [0,.115]) tone(t+gap,{type:'sine',f0:gap?145:164,f1:66,expo:true,slide:.09,dur:.12,gain:gap?.24:.42,attack:.006});
  },
  snap(t) {
    burst(t,{ft:'bandpass',f0:1250,q:.8,dur:.13,gain:.58});
    burst(t+.04,{ft:'highpass',f0:2700,dur:.045,gain:.32});
    tone(t,{type:'triangle',f0:225,f1:46,expo:true,slide:.2,dur:.26,gain:.54,attack:.002});
  },
  boop(t) {
    tone(t, { type: 'sine', f0: 440, f1: 300, slide: 0.14, dur: 0.16, gain: 0.2 });
    tone(t + 0.02, { type: 'triangle', f0: 220, f1: 160, slide: 0.14, dur: 0.16, gain: 0.12 });
  },
};

const VIB = {
  slap: 10, flip: 8, match: [12, 25, 16], special: [14, 30, 22],
  ppeok: [28, 45, 38], bonus: 12, prompt: [10, 40, 10], go: 18,
  draw: 6, attack: 14, alert: [12, 25, 12], joker: [25, 40, 25],
  streak: [8, 18, 10], ding: [10, 20, 12], coin: 8, coinrain: [15, 25, 15, 25, 40],
  chip: 8, wrong: [18, 35, 18], deal: 10, fold: 6,
  win: [30, 45, 30, 45, 90], naga: 30, stop: 18, tap: 0, shuffle: 0,
  bisang: [20, 35, 20, 35, 45], steal: [8, 18, 8], stone: 14, pop: 8, boop: [10, 22], chatpop: 6,
};

export function vibrateFor(name) {
  if (muted) return;
  const p = VIB[name];
  if (!p) return;
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(p);
  } catch (e) { /* ignore */ }
}

export function play(name, delay = 0, param) {
  if (muted) return;
  const c = ensureCtx();
  if (!c) return;
  if (c.state === 'suspended') {
    try { c.resume().catch(() => {}); } catch (e) { /* ignore */ }
  }
  const fn = SOUNDS[name];
  if (!fn) return;
  try { fn(c.currentTime + 0.01 + Math.max(0, delay), param); } catch (e) { /* ignore */ }
}

// 첫 사용자 제스처에서 AudioContext 잠금 해제
if (typeof window !== 'undefined') {
  const onFirst = () => {
    unlock();
    window.removeEventListener('pointerdown', onFirst, true);
    window.removeEventListener('touchstart', onFirst, true);
    window.removeEventListener('keydown', onFirst, true);
  };
  window.addEventListener('pointerdown', onFirst, true);
  window.addEventListener('touchstart', onFirst, true);
  window.addEventListener('keydown', onFirst, true);
}
