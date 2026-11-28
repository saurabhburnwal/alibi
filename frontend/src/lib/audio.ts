import type { VisualTell } from "../types/api";
import investigationLoopSrc from "../assets/noir/music/investigation_loop.mp3";
import tensionLoopSrc from "../assets/noir/music/tension_loop.mp3";

export type MusicMood = "investigation" | "tension";

const BASE_MUSIC_VOLUME = 0.24;
const DUCKED_MUSIC_VOLUME = 0.065;

class SoundEngine {
  private ctx: AudioContext | null = null;
  private lastTickAt = 0;
  private ambienceNodes: {
    source: AudioBufferSourceNode;
    hum: OscillatorNode;
    lfo: OscillatorNode;
    master: GainNode;
  } | null = null;

  private tracks: Record<MusicMood, HTMLAudioElement> | null = null;
  private musicMood: MusicMood = "investigation";
  private voiceDucked = false;
  private fadeTimer: number | null = null;
  private fallbackMusicTimer: number | null = null;
  private usingProceduralFallback = false;

  public muted = localStorage.getItem("alibi_sfx_muted") === "1";
  public ambienceOn = localStorage.getItem("alibi_ambience_on") !== "0";
  public musicOn = localStorage.getItem("alibi_music_on") !== "0";

  private ensureCtx(): AudioContext | null {
    if (typeof window === "undefined") return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private ensureTracks(): Record<MusicMood, HTMLAudioElement> | null {
    if (typeof window === "undefined" || typeof Audio === "undefined") {
      return null;
    }
    if (!this.tracks) {
      const inv = new Audio(investigationLoopSrc);
      inv.loop = true;
      inv.preload = "auto";
      inv.volume = 0;

      const ten = new Audio(tensionLoopSrc);
      ten.loop = true;
      ten.preload = "auto";
      ten.volume = 0;

      this.tracks = { investigation: inv, tension: ten };
    }
    return this.tracks;
  }

  private targetMusicVolume(): number {
    if (!this.musicOn) return 0;
    return this.voiceDucked ? DUCKED_MUSIC_VOLUME : BASE_MUSIC_VOLUME;
  }

  private scheduleVolumeCrossfade() {
    if (typeof window === "undefined") return;
    if (this.fadeTimer !== null) {
      window.clearInterval(this.fadeTimer);
      this.fadeTimer = null;
    }
    const tracks = this.tracks;
    if (!tracks) return;

    const targetActive = this.targetMusicVolume();
    this.fadeTimer = window.setInterval(() => {
      let settled = true;
      (["investigation", "tension"] as MusicMood[]).forEach((mood) => {
        const el = tracks[mood];
        const goal = this.musicOn && this.musicMood === mood ? targetActive : 0;
        const diff = goal - el.volume;
        if (Math.abs(diff) <= 0.018) {
          el.volume = goal;
          if (goal === 0 && !el.paused && !this.musicOn) {
            el.pause();
          }
        } else {
          settled = false;
          el.volume = Math.max(0, Math.min(1, el.volume + diff * 0.28));
        }
      });
      if (settled && this.fadeTimer !== null) {
        window.clearInterval(this.fadeTimer);
        this.fadeTimer = null;
      }
    }, 45);
  }

  private startProceduralMusicFallback() {
    if (this.fallbackMusicTimer !== null || typeof window === "undefined") return;
    this.usingProceduralFallback = true;
    let step = 0;
    const invRoots = [146.83, 130.81, 116.54, 110.0]; // Dm9 -> Cm9 -> Bbmaj7 -> A7alt
    const tenRoots = [146.83, 155.56, 138.59, 110.0]; // Dm -> Eb -> C#dim -> A7
    this.fallbackMusicTimer = window.setInterval(() => {
      if (!this.musicOn) return;
      const ctx = this.ensureCtx();
      if (!ctx) return;
      const scale = this.musicMood === "tension" ? tenRoots : invRoots;
      const root = scale[step % scale.length];
      const volScale = this.voiceDucked ? 0.35 : 1.0;

      // Warm upright bass pulse + smoky Rhodes minor triad
      const playNote = (freq: number, dur: number, gainPeak: number, type: OscillatorType, delay = 0) => {
        const now = ctx.currentTime + delay;
        const osc = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now);
        filter.type = "lowpass";
        filter.frequency.setValueAtTime(680, now);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(gainPeak * volScale, now + 0.06);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + dur + 0.03);
      };

      playNote(root * 0.5, 1.4, 0.055, "triangle", 0);
      playNote(root * 0.75, 1.1, 0.04, "triangle", 0.9);
      playNote(root * 1.2, 1.7, 0.024, "sine", 0.12);
      playNote(root * 1.5, 1.7, 0.02, "sine", 0.16);
      playNote(root * 1.8, 1.6, 0.016, "sine", 0.2);
      step += 1;
    }, 1850);
  }

  private stopProceduralMusicFallback() {
    if (this.fallbackMusicTimer !== null && typeof window !== "undefined") {
      window.clearInterval(this.fallbackMusicTimer);
      this.fallbackMusicTimer = null;
    }
    this.usingProceduralFallback = false;
  }

  startMusic() {
    if (!this.musicOn) return;
    const tracks = this.ensureTracks();
    if (!tracks) return;

    const activeTrack = tracks[this.musicMood];
    const otherMood: MusicMood =
      this.musicMood === "investigation" ? "tension" : "investigation";
    const otherTrack = tracks[otherMood];

    const playPromise = activeTrack.play();
    if (playPromise !== undefined) {
      playPromise
        .then(() => {
          this.stopProceduralMusicFallback();
          // Warm silent stem in sync so mood crossfades are instantaneous
          if (otherTrack.paused) {
            otherTrack.volume = 0;
            otherTrack.play().catch(() => {});
          }
          this.scheduleVolumeCrossfade();
        })
        .catch((err: unknown) => {
          const name = (err as { name?: string } | null)?.name || "";
          // Autoplay blocked before first gesture: wait for unlockOnGesture()
          if (name === "NotAllowedError") return;
          this.startProceduralMusicFallback();
        });
    } else {
      this.scheduleVolumeCrossfade();
    }
  }

  stopMusic() {
    this.stopProceduralMusicFallback();
    if (!this.tracks) return;
    this.scheduleVolumeCrossfade();
  }

  toggleMusic(): boolean {
    this.musicOn = !this.musicOn;
    localStorage.setItem("alibi_music_on", this.musicOn ? "1" : "0");
    if (this.musicOn) {
      this.startMusic();
    } else {
      this.stopMusic();
    }
    return this.musicOn;
  }

  setMusicMood(mood: MusicMood) {
    if (this.musicMood === mood) return;
    this.musicMood = mood;
    if (!this.musicOn) return;
    if (this.usingProceduralFallback) return;
    const tracks = this.ensureTracks();
    if (!tracks) return;
    const nextTrack = tracks[mood];
    if (nextTrack.paused) {
      nextTrack.volume = 0;
      nextTrack.play().catch(() => {});
    }
    this.scheduleVolumeCrossfade();
  }

  setVoiceDuck(ducked: boolean) {
    if (this.voiceDucked === ducked) return;
    this.voiceDucked = ducked;
    if (this.tracks && this.musicOn) {
      this.scheduleVolumeCrossfade();
    }
  }

  isAmbiencePlaying(): boolean {
    return Boolean(this.ambienceNodes && this.ctx && this.ctx.state === "running");
  }

  unlockOnGesture() {
    const ctx = this.ensureCtx();
    if (ctx && this.ambienceOn && !this.ambienceNodes) {
      this.startAmbience();
    }
    if (this.musicOn) {
      const activePaused = !this.tracks || this.tracks[this.musicMood].paused;
      if (activePaused && !this.usingProceduralFallback) {
        this.startMusic();
      }
    }
  }

  toggle(): boolean {
    this.muted = !this.muted;
    localStorage.setItem("alibi_sfx_muted", this.muted ? "1" : "0");
    if (!this.muted) this.paperFlip();
    return this.muted;
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType = "triangle",
    gainVal = 0.08,
    delay = 0
  ) {
    if (this.muted) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private noiseBurst(
    duration: number,
    freq: number,
    q = 0.9,
    gainVal = 0.08,
    delay = 0
  ) {
    if (this.muted) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const length = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const now = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(freq, now);
    filter.Q.setValueAtTime(q, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + duration + 0.015);
  }

  typeTick() {
    if (this.muted) return;
    const now = performance.now();
    if (now - this.lastTickAt < 58) return;
    this.lastTickAt = now;
    this.tone(240 + Math.random() * 90, 0.02, "square", 0.042);
  }

  paperFlip() {
    this.noiseBurst(0.065, 1750, 0.8, 0.09);
    this.tone(340, 0.05, "triangle", 0.05);
  }

  pinLock() {
    this.noiseBurst(0.035, 2200, 1.1, 0.06);
    this.tone(320, 0.06, "triangle", 0.075, 0);
    this.tone(560, 0.09, "sine", 0.08, 0.04);
  }

  stampSlam() {
    this.noiseBurst(0.14, 420, 0.7, 0.14);
    this.tone(92, 0.22, "sawtooth", 0.13, 0);
    this.tone(184, 0.22, "triangle", 0.1, 0.03);
    this.tone(293.66, 0.28, "sine", 0.08, 0.07);
  }

  heldFirm() {
    this.tone(155, 0.11, "triangle", 0.085, 0);
    this.tone(125, 0.14, "triangle", 0.085, 0.07);
  }

  chairUnlock() {
    this.tone(523.25, 0.13, "sine", 0.085, 0);
    this.tone(659.25, 0.16, "sine", 0.095, 0.07);
    this.tone(783.99, 0.26, "sine", 0.105, 0.14);
  }

  lawyerUp() {
    this.tone(180, 0.2, "sawtooth", 0.1, 0);
    this.tone(110, 0.38, "sawtooth", 0.11, 0.12);
  }

  playTellFoley(tell: VisualTell) {
    if (this.muted || tell === "calm" || tell === "lawyered_up") return;
    if (tell === "hand_tremor") {
      this.noiseBurst(0.03, 980, 1.2, 0.075, 0);
      this.tone(135, 0.035, "triangle", 0.07, 0);
      this.tone(152, 0.035, "triangle", 0.07, 0.065);
      this.noiseBurst(0.03, 1080, 1.2, 0.075, 0.13);
      this.tone(142, 0.035, "triangle", 0.07, 0.13);
    } else if (tell === "eye_dart") {
      this.tone(112, 0.18, "sine", 0.075, 0);
      this.tone(94, 0.18, "sine", 0.075, 0.08);
    } else if (tell === "sweat_nervous") {
      this.tone(62, 0.12, "sine", 0.09, 0);
      this.tone(62, 0.12, "sine", 0.09, 0.16);
    } else if (tell === "defensive_glare") {
      this.noiseBurst(0.09, 320, 0.75, 0.12, 0);
      this.tone(78, 0.2, "triangle", 0.11, 0);
      this.tone(128, 0.14, "triangle", 0.1, 0.01);
    } else if (tell === "rattled_crack") {
      this.noiseBurst(0.11, 520, 0.85, 0.11, 0);
      this.tone(92, 0.2, "triangle", 0.095, 0);
      this.tone(1180, 0.24, "sine", 0.07, 0.03);
      this.tone(1480, 0.24, "sine", 0.07, 0.06);
    }
  }

  startAmbience() {
    if (this.ambienceNodes) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;

    const sampleRate = ctx.sampleRate;
    const length = sampleRate * 4;
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.055 * white) / 1.055;
      const droplet = Math.random() < 0.0022 ? (Math.random() - 0.5) * 0.65 : 0;
      data[i] = Math.max(-1, Math.min(1, lastOut * 2.4 + droplet));
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 1350;
    filter.Q.value = 0.55;

    const lfo = ctx.createOscillator();
    lfo.type = "sine";
    lfo.frequency.value = 0.14;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 320;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);

    const hum = ctx.createOscillator();
    hum.type = "sine";
    hum.frequency.value = 58;
    const humGain = ctx.createGain();
    humGain.gain.value = 0.06;

    const now = ctx.currentTime;
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.001, now);
    master.gain.linearRampToValueAtTime(0.11, now + 0.35);

    source.connect(filter);
    filter.connect(master);
    hum.connect(humGain);
    humGain.connect(master);
    master.connect(ctx.destination);

    source.start();
    hum.start();
    lfo.start();
    this.ambienceNodes = { source, hum, lfo, master };
  }

  stopAmbience() {
    if (!this.ambienceNodes) return;
    try {
      this.ambienceNodes.source.stop();
      this.ambienceNodes.hum.stop();
      this.ambienceNodes.lfo.stop();
      this.ambienceNodes.master.disconnect();
    } catch {
      // Ignore already stopped nodes
    }
    this.ambienceNodes = null;
  }

  toggleAmbience(): boolean {
    this.ambienceOn = !this.ambienceOn;
    localStorage.setItem("alibi_ambience_on", this.ambienceOn ? "1" : "0");
    if (this.ambienceOn) {
      this.startAmbience();
    } else {
      this.stopAmbience();
    }
    return this.ambienceOn;
  }
}

export const sfx = new SoundEngine();

let activeAudio: HTMLAudioElement | null = null;

export function stopSuspectVoice() {
  if (activeAudio) {
    activeAudio.pause();
    activeAudio = null;
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
  sfx.setVoiceDuck(false);
}

export async function playSuspectVoice(
  caseId: string,
  suspectId: string,
  text: string,
  visualTell: VisualTell = "calm"
): Promise<void> {
  stopSuspectVoice();
  const clean = String(text || "").trim();
  if (!clean) return;

  sfx.setVoiceDuck(true);
  try {
    const resp = await fetch(`/cases/${caseId}/suspects/${suspectId}/tts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text: clean.slice(0, 580),
        visual_tell: visualTell,
      }),
    });
    if (!resp.ok) throw new Error("TTS fallback");
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    activeAudio = audio;
    const restore = () => {
      URL.revokeObjectURL(url);
      if (activeAudio === audio) {
        activeAudio = null;
        sfx.setVoiceDuck(false);
      }
    };
    audio.onended = restore;
    audio.onerror = restore;
    await audio.play();
  } catch {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      const utter = new SpeechSynthesisUtterance(clean);
      utter.rate = 0.98;
      utter.onend = () => sfx.setVoiceDuck(false);
      utter.onerror = () => sfx.setVoiceDuck(false);
      window.speechSynthesis.speak(utter);
    } else {
      sfx.setVoiceDuck(false);
    }
  }
}
