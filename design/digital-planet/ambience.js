// Original synthesized ambience. Nothing is fetched or started before a user gesture.
export function soundscape(button,diagnostic=false) {
  let meter, samples;
  const Audio = window.AudioContext || window.webkitAudioContext;
  let level = .68;
  let audio, mix, surf, air, pad, glass, noise;
  let enabled = false, held = false, position = 0, cue = -1;
  let timer, fadeTimer, beat = 0, nextBeat = 0, lastCue = -1;
  const volume = (node,value,time=.18) => node.gain.setTargetAtTime(value,audio.currentTime,time);

  function gain(parent,value=0) {
    const node = audio.createGain();
    node.gain.value = value;
    node.connect(parent);
    return node;
  }
  function drift(param,frequency,amount) {
    const lfo = audio.createOscillator();
    lfo.frequency.value = frequency;
    lfo.connect(gain(param,amount));
    lfo.start();
  }
  function wind(parent,freq,rate) {
    const source = audio.createBufferSource();
    const filter = audio.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = freq;
    filter.Q.value = .68;
    drift(filter.frequency,rate,freq*.44);
    source.buffer = noise;
    source.loop = true;
    source.connect(filter).connect(parent);
    source.start(0,rate*11);
  }
  function build() {
    audio = new Audio();
    mix = gain(audio.destination);
    if (diagnostic) {
      meter = audio.createAnalyser();
      mix.connect(meter);
      samples = new Float32Array(meter.fftSize);
    }
    surf = gain(mix);
    air = gain(mix);
    pad = gain(mix);
    glass = gain(mix,.77);
    const echo = audio.createDelay();
    echo.delayTime.value = .47;
    glass.connect(echo).connect(gain(mix,.23));
    echo.connect(gain(echo,.31));
    noise = audio.createBuffer(2,audio.sampleRate*5,audio.sampleRate);
    for (let channel=0;channel<2;channel++) {
      const data = noise.getChannelData(channel);
      for (let i=0;i<data.length;i++) data[i] = Math.random()*2-1;
    }
    wind(surf,640,.112);
    wind(surf,1530,.077);
    wind(air,310,.036);
    drift(surf.gain,.126,.014);
    // Slow, detuned open fifths under a sparse pentatonic melody.
    for (const [i,hz] of [146.83,220,293.66,369.99,440.37].entries()) {
      const voice = audio.createOscillator();
      voice.frequency.value = hz;
      const envelope = gain(pad,.26-i*.037);
      drift(envelope.gain,.041+i*.012,.095);
      drift(voice.detune,.084+i*.014,3);
      voice.connect(envelope);
      voice.start();
    }
  }
  function note(hz,level,at,duration,attack=.015) {
    const tone = audio.createOscillator();
    const envelope = gain(glass);
    tone.frequency.value = hz;
    envelope.gain.setValueAtTime(0,at);
    envelope.gain.linearRampToValueAtTime(level,at+attack);
    envelope.gain.exponentialRampToValueAtTime(.00008,at+duration);
    tone.connect(envelope);
    tone.start(at);
    tone.stop(at+duration+.03);
  }
  function rustle(delay,frequency,length) {
    const at = audio.currentTime+delay;
    const source = audio.createBufferSource();
    const filter = audio.createBiquadFilter();
    const envelope = gain(mix);
    source.buffer = noise;
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(frequency,at);
    filter.frequency.exponentialRampToValueAtTime(frequency*.32,at+length);
    envelope.gain.setValueAtTime(0,at);
    envelope.gain.linearRampToValueAtTime(.18,at+length*.29);
    envelope.gain.exponentialRampToValueAtTime(.0001,at+length);
    source.connect(filter).connect(envelope);
    source.start(at,delay,length);
  }
  function tease() {
    if (!enabled || held || document.hidden) return;
    for (const delay of [0,.42,.91]) rustle(delay,4350,.085);
    note(1318.51,.046,audio.currentTime+.32,.33);
    note(880,.052,audio.currentTime+1.38,.47);
  }
  function respond(index) {
    const t = audio.currentTime;
    if (t-lastCue<.65) return;
    lastCue = t;
    if (index===1) {
      note(293.66,.082,t,3.6);
      note(587.33,.04,t+.07,2.9);
    } else if (index===2) {
      note(440,.065,t,.34);
      note(659.26,.051,t+.16,.59);
    } else if (index===3) {
      rustle(0,3400,.43);
      rustle(.24,2470,.5);
    } else {
      note(index===4 ? 880 : 587.33,.043,t,4,.16);
      note(440,.057,t+.38,4.5,.24);
    }
  }
  function score() {
    if (audio.currentTime+.16<nextBeat) return;
    const at = Math.max(nextBeat,audio.currentTime);
    const tones = [293.66,440,659.26,587.33,369.99,440,329.63,220];
    const pitch = tones[beat%tones.length];
    if (Math.abs(position-2)<.25) {
      for (const delay of [0,.13,.34,.58]) rustle(delay,1560+delay*1370,.032);
    }
    const level = position>=2 && position<3.5 ? .034 : .057;
    note(pitch,level,at,4.7,.075);
    note(pitch*2,level*.23,at,2.5);
    nextBeat = at+[2.1,1.4,3.5,4.2][beat%4]*(position>3.5 ? 1.28 : 1);
    beat++;
  }
  function follow(progress) {
    position = progress;
    if (!audio || !enabled || held || document.hidden) return;
    const shore = Math.max(0,1-progress/2);
    const harbor = Math.max(0,1-Math.abs(progress-1));
    const night = Math.max(0,progress-3);
    volume(surf,.016+.095*shore+.12*harbor+.026*night);
    volume(air,.027+.083*harbor+.035*night);
    volume(pad,.21-.064*harbor-.063*night,.46);
    const current = Math.round(progress);
    // Only play a scene cue when a shot settles, even during fast scrubbing.
    if (Math.abs(progress-current)<.19 && cue!==current) {
      cue = current;
      respond(current);
    }
  }
  function sync() {
    clearInterval(timer);
    clearTimeout(fadeTimer);
    const active = enabled && !held && !document.hidden;
    button.classList.toggle("playing",active);
    button.setAttribute("aria-pressed",String(enabled));
    button.title = enabled ? "关闭环境声" : "开启环境声";
    if (!audio) return;
    if (active) {
      audio.resume().catch(unavailable);
      volume(mix,level,.1);
      follow(position);
      score();
      timer = setInterval(score,120);
    } else {
      volume(mix,0,.023);
      fadeTimer = setTimeout(() => audio.suspend(),145);
    }
  }
  function unavailable() {
    enabled = false;
    clearInterval(timer);
    clearTimeout(fadeTimer);
    audio?.close().catch(() => {});
    audio = null;
    button.classList.remove("playing");
    button.setAttribute("aria-pressed","false");
    button.title = "当前浏览器无法播放环境声";
    button.disabled = true;
  }
  button.hidden = !Audio;
  button.onclick = () => {
    try {
      if (!audio) build();
      enabled = !enabled;
      if (enabled) held = false;
      sync();
    } catch {
      unavailable();
    }
  };
  return {
    follow, tease,
    peak() {
      if (!meter || !enabled || audio?.state!=="running") return 0;
      meter.getFloatTimeDomainData(samples);
      return Math.max(...samples).toFixed(3);
    },
    volume(value) {
      level = value;
      if (enabled && !held && audio) volume(mix,level,.04);
    },
    pause(value) { held = value; sync(); }
  };
}
