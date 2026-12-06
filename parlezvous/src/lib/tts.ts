import toast from 'svelte-french-toast';

export let ttsAudioContext: AudioContext | null = null;
export let ttsPlaybackRate: number = 1.0;
let mediaElementSource: MediaElementAudioSourceNode | null = null;
let hiddenAudioElement: HTMLAudioElement | null = null;
export let lipsyncNodeRef: any = null;

function ensureAudioElement(): HTMLAudioElement {
    if (!hiddenAudioElement) {
        hiddenAudioElement = document.createElement('audio');
        hiddenAudioElement.preservesPitch = true;
        hiddenAudioElement.style.display = 'none';
        document.body.appendChild(hiddenAudioElement);
    }
    return hiddenAudioElement;
}

// Initialize the shared audio element (and WebAudio graph only when lip-sync needs it)
export function initTTSAudio() {
    ensureAudioElement();
}

function ensureWebAudioGraph() {
    const audioEl = ensureAudioElement();
    if (!ttsAudioContext) {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        if (!AudioCtx) return;
        ttsAudioContext = new AudioCtx();
    }
    if (!mediaElementSource && ttsAudioContext) {
        mediaElementSource = ttsAudioContext.createMediaElementSource(audioEl);
        mediaElementSource.connect(ttsAudioContext.destination);
    }
}

export function setLipSyncNode(node: any) {
    lipsyncNodeRef = node;
    if (lipsyncNodeRef) {
        ensureWebAudioGraph();
        if (mediaElementSource) {
            mediaElementSource.connect(lipsyncNodeRef);
        }
    }
}

export function setPlaybackRate(rate: number) {
    ttsPlaybackRate = rate;
    if (hiddenAudioElement) {
        hiddenAudioElement.playbackRate = rate;
    }
}

export function sanitizeTTSInput(text: string): string {
    // Strip markdown formatting (*, _, ~, `)
    let sanitized = text.replace(/[*_~`]/g, '');
    // Strip emojis
    sanitized = sanitized.replace(/[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F700}-\u{1F77F}\u{1F780}-\u{1F7FF}\u{1F800}-\u{1F8FF}\u{1F900}-\u{1F9FF}\u{1FA00}-\u{1FA6F}\u{1FA70}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/gu, '');
    // Replace newlines with spaces
    sanitized = sanitized.replace(/\n/g, ' ');
    // Strip LLM control tokens
    sanitized = sanitized.replace(/<start_of_turn>\s*model\s*/g, '');
    sanitized = sanitized.replace(/<start_of_turn>/g, '');
    sanitized = sanitized.replace(/<end_of_turn>/g, '');
    return sanitized;
}

export function chunkSentences(text: string, locale: string = 'en'): string[] {
    if (!text.trim()) return [];

    const isValidBcp47 = /^[a-z]{2,3}(-[a-zA-Z0-9]+)*$/i.test(locale);
    const segmenterLocale = isValidBcp47 ? locale : undefined;

    try {
        const sentenceSegmenter = new Intl.Segmenter(segmenterLocale, { granularity: 'sentence' });
        const sentences = Array.from(sentenceSegmenter.segment(text))
            .map((s) => s.segment.trim())
            .filter((s) => s.length > 0);

        return pairSegments(sentences);
    } catch (e) {
        console.warn(`Intl.Segmenter failed for locale '${segmenterLocale}', falling back to 'en'`, e);
        const sentenceSegmenter = new Intl.Segmenter('en', { granularity: 'sentence' });
        const sentences = Array.from(sentenceSegmenter.segment(text))
            .map((s) => s.segment.trim())
            .filter((s) => s.length > 0);
        return pairSegments(sentences);
    }
}

function pairSegments(segments: string[]): string[] {
    const paired: string[] = [];
    for (let i = 0; i < segments.length; i += 2) {
        const chunk = i + 1 < segments.length
            ? segments[i] + ' ' + segments[i + 1]
            : segments[i];
        paired.push(chunk.trim());
    }
    return paired.filter((s) => s.length > 0);
}

/**
 * Wrap raw 16-bit mono little-endian PCM bytes in a standard 44-byte RIFF/WAVE header
 * so HTML5 <audio> plays identically across Linux WebKitGTK, macOS, Windows, and Android.
 */
function pcm16ToWavBlob(pcmBytes: Uint8Array, sampleRate: number): Blob {
    const numChannels = 1;
    const bitsPerSample = 16;
    const byteRate = sampleRate * numChannels * (bitsPerSample / 8);
    const blockAlign = numChannels * (bitsPerSample / 8);
    const dataSize = pcmBytes.byteLength;

    const buffer = new ArrayBuffer(44 + dataSize);
    const view = new DataView(buffer);

    const writeStr = (offset: number, str: string) => {
        for (let i = 0; i < str.length; i++) {
            view.setUint8(offset + i, str.charCodeAt(i));
        }
    };

    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + dataSize, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true); // PCM chunk size
    view.setUint16(20, 1, true); // PCM format
    view.setUint16(22, numChannels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, byteRate, true);
    view.setUint16(32, blockAlign, true);
    view.setUint16(34, bitsPerSample, true);
    writeStr(36, 'data');
    view.setUint32(40, dataSize, true);

    new Uint8Array(buffer, 44).set(pcmBytes);
    return new Blob([buffer], { type: 'audio/wav' });
}

export async function playTTS(
    text: string,
    _ttsServerUrl: string,
    onAnim?: (animCode: string, delayMs: number) => void,
    targetLang: string = 'en'
) {
    await playSupertonicTTS(text, onAnim, targetLang);
}

export function normalizeSupertonicLocale(langStr: string): string {
    const langMap: Record<string, string> = {
        english: 'en', korean: 'ko', japanese: 'ja', arabic: 'ar',
        bulgarian: 'bg', czech: 'cs', danish: 'da', german: 'de',
        greek: 'el', spanish: 'es', estonian: 'et', finnish: 'fi',
        french: 'fr', hindi: 'hi', croatian: 'hr', hungarian: 'hu',
        indonesian: 'id', italian: 'it', lithuanian: 'lt', latvian: 'lv',
        dutch: 'nl', polish: 'pl', portuguese: 'pt', romanian: 'ro',
        russian: 'ru', slovak: 'sk', slovenian: 'sl', swedish: 'sv',
        turkish: 'tr', ukrainian: 'uk', vietnamese: 'vi'
    };
    const cleanLocale = langStr.trim().toLowerCase();
    return langMap[cleanLocale] || cleanLocale;
}

export async function playSupertonicTTS(
    text: string,
    onAnim?: (animCode: string, delayMs: number) => void,
    targetLang: string = 'en'
) {
    const audioEl = ensureAudioElement();
    if (ttsAudioContext && ttsAudioContext.state === 'suspended') {
        await ttsAudioContext.resume().catch(() => {});
    }

    const sanitized = sanitizeTTSInput(text);
    const animRegex = /[<\[]anim:([a-zA-Z0-9_-]+)[>\]]/g;
    const textWithAnchors = sanitized.replace(animRegex, '|||ANIM_$1|||');

    const bcp47Locale = normalizeSupertonicLocale(targetLang);
    const chunks = chunkSentences(textWithAnchors, bcp47Locale);

    let invoke: any;
    if ((window as any).__TAURI_INTERNALS__) {
        try {
            const core = await import('@tauri-apps/api/core');
            invoke = core.invoke;
        } catch (e) {
            console.warn('Could not load tauri api', e);
            return;
        }
    } else if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        const cleanText = sanitized.replace(animRegex, '').trim();
        if (cleanText) {
            window.speechSynthesis.cancel();
            const utter = new SpeechSynthesisUtterance(cleanText);
            utter.lang = bcp47Locale;
            utter.rate = ttsPlaybackRate;
            window.speechSynthesis.speak(utter);
        }
        return;
    } else {
        return;
    }

    for (const chunk of chunks) {
        if (!chunk.trim()) continue;

        const anchorRegex = /\|\|\|ANIM_([a-zA-Z0-9_-]+)\|\|\|/g;
        const animsForThisChunk: string[] = [];
        let match;

        while ((match = anchorRegex.exec(chunk)) !== null) {
            animsForThisChunk.push(match[1]);
        }

        const cleanChunk = chunk.replace(anchorRegex, '').trim();
        if (!cleanChunk) continue;

        try {
            const response = (await invoke('generate_supertonic_tts', {
                text: cleanChunk,
                lang: targetLang,
                speed: ttsPlaybackRate,
                steps: 6
            })) as { audioBytes: number[]; sampleRate: number };

            const pcmBytes = new Uint8Array(response.audioBytes);
            if (pcmBytes.byteLength < 2) continue;

            const sampleRate = response.sampleRate || 44100;
            const wavBlob = pcm16ToWavBlob(pcmBytes, sampleRate);
            const url = URL.createObjectURL(wavBlob);

            try {
                if (ttsAudioContext && ttsAudioContext.state === 'suspended') {
                    await ttsAudioContext.resume().catch(() => {});
                }

                audioEl.src = url;
                audioEl.playbackRate = ttsPlaybackRate;
                audioEl.load();

                await audioEl.play();

                if (onAnim && animsForThisChunk.length > 0) {
                    onAnim(animsForThisChunk[0], 0);
                }

                await new Promise<void>((resolve) => {
                    audioEl.onended = () => resolve();
                    audioEl.onerror = (e) => {
                        console.warn('Audio playback interrupted', e);
                        resolve();
                    };
                });
            } catch (playErr) {
                console.error('HTMLAudioElement playback error:', playErr);
                toast.error('Audio playback failed: ' + String(playErr));
            } finally {
                URL.revokeObjectURL(url);
            }
        } catch (error) {
            toast.error('Supertonic TTS: ' + String(error));
            console.error('Supertonic TTS Error:', error);
        }
    }
}

export async function playSmartTTS(
    text: string,
    _ttsServerUrl: string,
    onAnim?: (animCode: string, delayMs: number) => void,
    targetLang: string = 'en'
) {
    // Use on-device Supertonic TTS across both Desktop and Mobile
    await playSupertonicTTS(text, onAnim, targetLang);
}
