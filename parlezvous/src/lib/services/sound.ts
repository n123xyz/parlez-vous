/**
 * Lightweight zero-dependency Web Audio API sound effects synthesizer
 * for tactile language learning feedback.
 */

let sharedCtx: AudioContext | null = null;
let soundEnabled = true;

try {
    if (typeof window !== 'undefined') {
        const saved = localStorage.getItem('parlezvous_sound_fx');
        if (saved !== null) {
            soundEnabled = saved === 'true';
        }
    }
} catch {
    // ignore storage errors
}

export function isSoundFxEnabled(): boolean {
    return soundEnabled;
}

export function setSoundFxEnabled(enabled: boolean): void {
    soundEnabled = enabled;
    try {
        if (typeof window !== 'undefined') {
            localStorage.setItem('parlezvous_sound_fx', String(enabled));
        }
    } catch {
        // ignore storage errors
    }
}

function getAudioCtx(): AudioContext | null {
    if (!soundEnabled || typeof window === 'undefined') return null;
    try {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        if (!AudioCtx) return null;
        if (!sharedCtx) {
            sharedCtx = new AudioCtx();
        }
        if (sharedCtx.state === 'suspended') {
            sharedCtx.resume().catch(() => {});
        }
        return sharedCtx;
    } catch {
        return null;
    }
}

export function playTap(): void {
    const ctx = getAudioCtx();
    if (!ctx) return;
    try {
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(640, now);
        osc.frequency.exponentialRampToValueAtTime(320, now + 0.045);
        gain.gain.setValueAtTime(0.06, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.05);
    } catch {
        // ignore audio errors
    }
}

export function playFlip(): void {
    const ctx = getAudioCtx();
    if (!ctx) return;
    try {
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(360, now);
        osc.frequency.exponentialRampToValueAtTime(580, now + 0.08);
        gain.gain.setValueAtTime(0.07, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.095);
    } catch {
        // ignore
    }
}

export function playCorrect(combo = 1): void {
    const ctx = getAudioCtx();
    if (!ctx) return;
    try {
        const now = ctx.currentTime;
        // Rise in pitch slightly with combo streak (capped at +7 semitones)
        const semitoneShift = Math.min(combo - 1, 7);
        const multiplier = Math.pow(2, semitoneShift / 12);
        const notes = [523.25 * multiplier, 659.25 * multiplier];

        notes.forEach((freq, idx) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            const start = now + idx * 0.075;
            osc.frequency.setValueAtTime(freq, start);
            gain.gain.setValueAtTime(0.11, start);
            gain.gain.exponentialRampToValueAtTime(0.001, start + 0.24);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(start);
            osc.stop(start + 0.25);
        });
    } catch {
        // ignore
    }
}

export function playWrong(): void {
    const ctx = getAudioCtx();
    if (!ctx) return;
    try {
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(220, now);
        osc.frequency.linearRampToValueAtTime(165, now + 0.18);
        gain.gain.setValueAtTime(0.1, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.21);
    } catch {
        // ignore
    }
}

export function playCelebration(): void {
    const ctx = getAudioCtx();
    if (!ctx) return;
    try {
        const now = ctx.currentTime;
        const notes = [523.25, 659.25, 783.99, 1046.5];
        notes.forEach((freq, idx) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            const start = now + idx * 0.085;
            osc.frequency.setValueAtTime(freq, start);
            gain.gain.setValueAtTime(0.12, start);
            gain.gain.exponentialRampToValueAtTime(0.001, start + 0.38);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(start);
            osc.stop(start + 0.4);
        });
    } catch {
        // ignore
    }
}
