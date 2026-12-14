'use strict';

function mountRiverAudio(button) {
  const key = 'river-game-sound';
  let enabled = true;
  try { enabled = localStorage.getItem(key) !== 'off'; } catch {}

  let audio, master, music, effects, wash, noise, pluck, timer;
  let nextBar = 0, bar = 0, chapter = 0, depth = 0;
  let unlocked = false;
  const chords = [[50,57,62],[48,55,60],[47,54,59],[45,52,57],[50,57,62],[47,54,59],[48,55,60],[45,52,57]];
  const melody = [[69,null,71],[74,null,null,69],[66,null,64],[62,null,null,57],
    [66,null,69],[71,null,null,66],[64,null,69],[62]];
  const effectTimes = new Map();

  function syncButton() {
    button.setAttribute('aria-pressed',String(enabled));
    button.textContent = enabled ? '声音开' : '声音关';
  }

  function initialize() {
    if (audio) return true;
    const Audio = window.AudioContext ?? window.webkitAudioContext;
    if (!Audio) return false;
    try { audio = new Audio(); } catch { return false; }

    master = audio.createGain();
    master.gain.value = 0;
    const limiter = audio.createDynamicsCompressor();
    limiter.threshold.value = -14;
    limiter.ratio.value = 5;
    master.connect(limiter).connect(audio.destination);
    music = audio.createGain();
    music.gain.value = .52;
    effects = audio.createGain();
    effects.gain.value = .70;
    wash = audio.createBiquadFilter();
    wash.type = 'lowpass';
    wash.frequency.value = 2650;
    music.connect(wash).connect(master);
    effects.connect(master);
    const reflection = audio.createDelay(.8);
    reflection.delayTime.value = .29;
    const room = audio.createGain();
    room.gain.value = .19;
    wash.connect(reflection).connect(room).connect(master);
    pluck = audio.createPeriodicWave(new Float32Array(6),new Float32Array([0,1,.26,.14,.065,.028]));

    noise = audio.createBuffer(1,audio.sampleRate*2,audio.sampleRate);
    const samples = noise.getChannelData(0);
    let seed = 17641, brown = 0;
    for (let i=0;i<samples.length;i++) {
      seed = (Math.imul(seed,1664525)+1013904223)>>>0;
      const white = seed/2147483648-1;
      brown = brown*.91+white*.09;
      const fade = Math.min(1,i/550,(samples.length-1-i)/550);
      samples[i] = (brown*.65+white*.35)*fade;
    }
    const rain = audio.createBufferSource();
    rain.buffer = noise;
    rain.loop = true;
    const river = audio.createBiquadFilter();
    river.type = 'lowpass';
    river.frequency.value = 470;
    const air = audio.createGain();
    air.gain.value = .085;
    rain.connect(river).connect(air).connect(master);
    rain.start();
    return true;
  }

  function note(midi, when, duration, level, destination, shape = 'sine', attack = .013, bend = 0) {
    const voice = audio.createOscillator();
    const env = audio.createGain();
    const hz = 440*2**((midi-69)/12);
    if (shape==='pluck') voice.setPeriodicWave(pluck);
    else voice.type = shape;
    voice.frequency.setValueAtTime(hz,when);
    if (bend) voice.frequency.exponentialRampToValueAtTime(hz*2**(bend/12),when+duration*.82);
    env.gain.setValueAtTime(.00008,when);
    env.gain.exponentialRampToValueAtTime(level,when+attack);
    env.gain.exponentialRampToValueAtTime(.00008,when+duration);
    voice.connect(env).connect(destination);
    voice.start(when);
    voice.stop(when+duration+.014);
    voice.onended = () => { voice.disconnect(); env.disconnect(); };
  }

  function texture(when,duration,frequency,level,end = frequency) {
    const source = audio.createBufferSource();
    source.buffer = noise;
    const filter = audio.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = .75;
    filter.frequency.setValueAtTime(frequency,when);
    filter.frequency.exponentialRampToValueAtTime(end,when+duration);
    const env = audio.createGain();
    env.gain.setValueAtTime(.00008,when);
    env.gain.exponentialRampToValueAtTime(level,when+.017);
    env.gain.exponentialRampToValueAtTime(.00008,when+duration);
    source.connect(filter).connect(env).connect(effects);
    source.start(when,(frequency%11)/12,duration+.02);
    source.onended = () => { source.disconnect(); filter.disconnect(); env.disconnect(); };
  }

  function scheduleMusic() {
    if (!enabled || audio.state !== 'running') return;
    const now = audio.currentTime;
    if (nextBar<now) nextBar = now+.055;
    if (nextBar>now+.32) return;
    const notes = chords[bar], line = melody[bar];
    const stride = 3.18;
    note(notes[0]-12,nextBar,3.15,.070,music,'sine',.53);
    note(notes[1],nextBar+.17,2.92,.024,music,'sine',.62);
    for (let index=0;index<line.length;index++) {
      if (line[index] === null) continue;
      const when = nextBar+.29+index*.68;
      const pitch = line[index]-(depth>1 ? 12 : 0);
      note(pitch,when,1.16,.048,music,'pluck',.024,-.10);
      note(pitch+12,when+.01,.34,.012,music,'sine',.011);
      note(pitch,when+.19,1.06,.012,music,'sine',.06);
    }
    if (chapter>0 && !depth) note(notes[2]+12,nextBar+1.78,1.36,.018,music,'sine',.41,.13);
    bar = (bar+1)%chords.length;
    nextBar += stride;
  }

  function unlock(event) {
    if (button.contains(event?.target ?? null) || !enabled || !initialize()) return;
    if (!unlocked || audio.state !== 'running') {
      audio.resume().then(() => { unlocked=true; scheduleMusic(); }).catch(() => {});
    }
    master.gain.setTargetAtTime(.86,audio.currentTime,.075);
    if (!timer) timer=setInterval(scheduleMusic,160);
  }

  function theme(nextChapter, nextDepth = 0) {
    chapter = nextChapter;
    depth = nextDepth;
    if (audio) wash.frequency.setTargetAtTime(depth ? 1370/(depth*.12+1) : 2650,audio.currentTime,.22);
  }

  function play(kind) {
    if (!enabled || !audio || audio.state === 'closed') return;
    const t = audio.currentTime+.012;
    const interval = kind==='align' || kind==='water' || kind==='stone-join' ? .28 : .065;
    if (t-(effectTimes.get(kind) ?? -Infinity)<interval) return;
    effectTimes.set(kind,t);
    const tone = (midi,delay,length,gain,type) => note(midi,t+delay,length,gain,effects,type);
    switch (kind) {
      case 'foot': texture(t,.13,550,.24,310); tone(40,0,.10,.057,'triangle'); break;
      case 'boat': texture(t,.26,540,.26,172); texture(t+.06,.22,1080,.09,410); break;
      case 'cut': texture(t,.29,1430,.26,275); tone(42,.035,.18,.09,'triangle'); break;
      case 'open': tone(62,0,.62,.085,'triangle'); tone(69,.10,.84,.09,'sine'); tone(74,.21,.94,.054,'sine'); break;
      case 'return': tone(74,0,.48,.060,'sine'); tone(66,.08,.63,.065,'triangle'); tone(62,.17,.79,.051,'sine'); break;
      case 'align': tone(69,0,.64,.072,'sine'); tone(74,.08,.70,.057,'sine'); break;
      case 'stone-join': tone(71,0,.16,.081,'triangle'); tone(78,.048,.23,.060,'sine'); break;
      case 'water': texture(t,.49,920,.13,440); tone(64,0,.66,.071,'sine'); tone(71,.12,.77,.052,'sine'); break;
      case 'turn': texture(t,.43,340,.22,195); tone(45,0,.27,.075,'triangle'); tone(57,.23,.40,.064,'sine'); break;
      case 'stamp': texture(t,.27,1180,.23,380); tone(47,.045,.34,.086,'triangle'); tone(59,.12,.58,.064,'sine'); break;
      case 'blocked': tone(47,0,.16,.033,'sine'); break;
      case 'finish':
        for (const [i,midi] of [50,57,62,66,69,74].entries()) tone(midi,i*.12,1.46,.070-i*.005,i<3?'triangle':'sine');
        break;
    }
  }

  syncButton();
  document.addEventListener('pointerdown',unlock,{capture:true,passive:true});
  document.addEventListener('keydown',unlock,{capture:true});
  button.addEventListener('click',() => {
    enabled = !enabled;
    try { localStorage.setItem(key,enabled?'on':'off'); } catch {}
    syncButton();
    if (enabled) { unlock(); play('align'); }
    else if (audio) {
      master.gain.setTargetAtTime(0,audio.currentTime,.045);
      clearInterval(timer);
      timer=undefined;
      nextBar=0;
    }
  });
  return { play,theme };
}
