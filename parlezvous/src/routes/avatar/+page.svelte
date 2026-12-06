<script lang="ts">
    import { invoke, convertFileSrc } from '@tauri-apps/api/core';
    import { onMount, onDestroy, tick } from 'svelte';
    import { ollamaState } from '$lib/state/ollama.svelte.ts';
    import { settingsState } from '$lib/state/settings.svelte.ts';
    import toast from 'svelte-french-toast';
    import { marked } from 'marked';
    import { open } from '@tauri-apps/plugin-dialog';
    import { initTTSAudio, playTTS, setPlaybackRate, ttsPlaybackRate, setLipSyncNode, playSupertonicTTS, playSmartTTS } from '$lib/tts';
    import { CURRICULUM_TIERS, getTierFromXP, getRandomThemeAndSubthemeForTier } from '$lib/curriculum';
    import { timeTracker } from '$lib/state/timeTracker.svelte.ts';
    import { 
        ROLEPLAY_SCENARIOS, 
        getScenarioById, 
        getScenarioInitialGreeting, 
        getScenarioStarterPhrases, 
        type RoleplayPersona 
    } from '$lib/roleplay';
    import { 
        roleplayState, 
        selectScenario, 
        clearScenario, 
        toggleObjective, 
        createCustomScenario 
    } from '$lib/state/roleplay.svelte.ts';
    import { awardXP } from '$lib/state/progress.svelte.ts';
    import { Trash2, Volume2, VolumeX, Compass, Theater, RefreshCw, X, Send } from 'lucide-svelte';
    import { page } from '$app/stores';

    // Module variables for heavy libraries to avoid TDZ (Temporal Dead Zone) crashes
    let THREE: any;
    let GLTFLoader: any;
    let VRMLoaderPlugin: any;
    let VRM: any;
    let VRMAnimationLoaderPlugin: any;
    let createVRMAnimationClip: any;
    let createWLipSyncNode: any;

    let canvasContainer: HTMLDivElement = undefined as any;
    let chatScrollContainer: HTMLDivElement = undefined as any;
    let rootScrollContainer: HTMLDivElement = undefined as any;
    let chatHistory = $state<{ role: string; content: string; correction?: string | null; audioBase64?: string }[]>([]);
    let currentInput = $state('');
    let isChatting = $state(false);
    let chatInputRef: HTMLTextAreaElement | null = $state(null);

    let currentVrm = $state<any>(null); // Use any for type as VRM is loaded dynamically
    let mixer: any = null;
    let timer: any = null;

    // Animation preload cache & crossfade state
    let animationsMap = new Map<string, any>();
    let idleAction: any = null;
    let activeAction: any = null;
    let isSpeaking = false; // Tracks if TTS is currently active
    let renderer: any = undefined as any;
    let scene: any = undefined as any;
    let camera: any = undefined as any;
    let animationFrameId: number = undefined as any;
    let handleResize: () => void = undefined as any;
    let resizeObserver: ResizeObserver | null = null;

    let audioContext: AudioContext = undefined as any;
    let lipsyncNode: any = undefined;

    let isLoading = $state(true);
    let libsLoaded = $state(false);
    let containerWidth = $state(0);
    let containerHeight = $state(0);
    
    let isIngesting = $state(false);
    let textbooks = $state<string[]>([]);
    let activeTextbook = $state<string | null>(null);
    let textbookSrc = $state<string | null>(null);
    let textbookError = $state(false);
    let activePage = $state<number | null>(null);
    let textbookDir = $state('');

    let viewMode = $state<'split' | 'avatar' | 'chat'>('split');
    let muteTts = $state(false);

    function setViewMode(mode: 'split' | 'avatar' | 'chat') {
        viewMode = mode;
        // Trigger resize so ThreeJS fixes aspect ratio after DOM flex layout shifts
        setTimeout(() => {
            window.dispatchEvent(new Event('resize'));
        }, 50);
    }

    let mapFollowMode = $state(true);
    let activeThemeId = $state<string | null>(null);
    let reviewThemeCandidate = $state<{ id: string; name: string } | null>(null);
    let showReviewModal = $state(false);

    // --- Roleplay & Personas State ---
    let scenarioCategory = $state<'all' | 'dining' | 'shopping' | 'travel' | 'services' | 'custom'>('all');
    let filteredScenarios = $derived(
        scenarioCategory === 'all' 
            ? ROLEPLAY_SCENARIOS 
            : ROLEPLAY_SCENARIOS.filter(s => s.category === scenarioCategory)
    );
    let starterPhrases = $derived(
        roleplayState.activeScenario 
            ? getScenarioStarterPhrases(roleplayState.activeScenario, settingsState.targetLanguage) 
            : []
    );
    let completedCount = $derived(
        roleplayState.activeScenario 
            ? roleplayState.activeScenario.objectives.filter(o => roleplayState.completedObjectives[o.id]).length 
            : 0
    );
    let totalObjectives = $derived(
        roleplayState.activeScenario 
            ? roleplayState.activeScenario.objectives.length 
            : 0
    );
    let currentLoadedVrm = $state(settingsState.activeVrm || 'avatar.vrm');

    // --- Handwriting Keyboard & Word Building State ---
    type HandwritingScript = 'korean' | 'russian' | 'ukrainian';
    const INITIALS = ['ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
    const VOWELS = ['ㅏ', 'ㅐ', 'ㅑ', 'ㅒ', 'ㅓ', 'ㅔ', 'ㅕ', 'ㅖ', 'ㅗ', 'ㅘ', 'ㅙ', 'ㅚ', 'ㅛ', 'ㅜ', 'ㅝ', 'ㅞ', 'ㅟ', 'ㅠ', 'ㅡ', 'ㅢ', 'ㅣ'];
    const FINALS = ['', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];

    const RUSSIAN_ALPHABET = [
        'а', 'б', 'в', 'г', 'д', 'е', 'ё', 'ж', 'з', 'и', 'й',
        'к', 'л', 'м', 'н', 'о', 'п', 'р', 'с', 'т', 'у', 'ф',
        'х', 'ц', 'ч', 'ш', 'щ', 'ъ', 'ы', 'ь', 'э', 'ю', 'я'
    ];

    const UKRAINIAN_ALPHABET = [
        'а', 'б', 'в', 'г', 'ґ', 'д', 'е', 'є', 'ж', 'з', 'и',
        'і', 'ї', 'й', 'к', 'л', 'м', 'н', 'о', 'п', 'р', 'с',
        'т', 'у', 'ф', 'х', 'ц', 'ч', 'ш', 'щ', 'ь', 'ю', 'я'
    ];

    let targetLangLower = $derived((settingsState.targetLanguage || '').trim().toLowerCase());
    let activeScript = $derived<HandwritingScript>(
        targetLangLower.includes('russian') ? 'russian' :
        targetLangLower.includes('ukrainian') ? 'ukrainian' :
        'korean'
    );

    let isKorean = $derived(activeScript === 'korean');
    let isCyrillic = $derived(activeScript === 'russian' || activeScript === 'ukrainian');
    let isWordBuildingSupported = $derived(
        targetLangLower.includes('korean') ||
        targetLangLower.includes('russian') ||
        targetLangLower.includes('ukrainian') ||
        !targetLangLower
    );

    $effect(() => {
        // Automatically reset drawing and buffers whenever active script changes
        const _ = activeScript;
        clearWord();
        clearHangulBlock();
    });

    let showHandwritingPanel = $state(false);
    let currentSlot = $state<'initial' | 'vowel' | 'final'>('initial');
    let blockInitial = $state<string | null>(null);
    let blockVowel = $state<string | null>(null);
    let blockFinal = $state<string | null>(null);

    // Cyrillic word building state
    let composedWord = $state<string>('');
    let isUppercase = $state<boolean>(false);
    let lastRecognizedLetter = $state<string | null>(null);

    let composedHangul = $derived.by(() => {
        if (!blockInitial) return '';
        const iIndex = INITIALS.indexOf(blockInitial);
        const vIndex = blockVowel ? VOWELS.indexOf(blockVowel) : -1;
        const fIndex = blockFinal ? FINALS.indexOf(blockFinal) : -1;

        if (iIndex === -1 || vIndex === -1) {
            return blockInitial + (blockVowel || '') + (blockFinal || '');
        }

        const charCode = 44032 + (iIndex * 588) + (vIndex * 28) + Math.max(0, fIndex);
        return String.fromCharCode(charCode);
    });

    let drawingCanvas = $state<HTMLCanvasElement>(undefined as any);
    let drawingCtx = $state<CanvasRenderingContext2D>(undefined as any);
    let isDrawingCanvas = false;
    type Point = { x: number, y: number };
    let currentStroke: Point[] = [];
    let allStrokes = $state<Point[][]>([]);
    let strokeStatusMsg = $state<string | null>(null);
    let isRecognizing = $state(false);

    // --- NEW: VAD & ASR State ---
    let isMicActive = $state(false);
    let vadState = $state<'inactive' | 'speaking' | 'processing'>('inactive');
    let micStream: MediaStream | null = null;
    let vadAudioCtx: AudioContext | null = null;
    let analyser: AnalyserNode | null = null;
    let audioProcessor: ScriptProcessorNode | null = null;
    let silenceThreshold = 0;
    let silenceThresholdManual = 0;
    let silenceStart = 0;
    
    // Raw audio buffer collection for WAV encoding
    let audioBuffers: Float32Array[] = [];
    let recordingLength = 0;

    async function loadTextbooks() {
        try {
            textbooks = (await invoke('list_textbooks')) as string[];
            if (!textbookDir) {
                textbookDir = (await invoke('get_textbook_dir')) as string;
            }
        } catch (e) {
            console.error("Failed to load textbooks:", e);
        }
    }

    function resolveTextbookSrc(name: string | null) {
        if (!name || !textbookDir) {
            textbookSrc = null;
            textbookError = false;
            return;
        }
        try {
            const fullPath = `${textbookDir}/${name}`;
            textbookSrc = convertFileSrc(fullPath);
            textbookError = false;
        } catch (e) {
            console.error('Failed to resolve textbook path:', e);
            textbookSrc = null;
            textbookError = true;
        }
    }

    async function handleUpload() {
        try {
            const selected = await open({
                multiple: false,
                filters: [{ name: 'Textbooks', extensions: ['pdf'] }]
            });

            if (selected) {
                const filePath = typeof selected === 'string' ? selected : (selected as any).path;
                isIngesting = true;
                
                await invoke('upload_and_ingest_textbook', { 
                    filePath: filePath, 
                    model: 'nomic-embed-text-v2-moe'
                });
                
                await loadTextbooks(); 
                activeTextbook = typeof selected === 'string' 
                    ? selected.split(/[/\\]/).pop() || null 
                    : (selected as any).name || null;
                resolveTextbookSrc(activeTextbook);
            }
        } catch (e) {
            console.error("Upload/Ingestion failed:", e);
            alert("Failed to upload: " + e);
        } finally {
            isIngesting = false;
        }
    }

    async function loadChatHistory() {
        try {
            const history: any = await invoke('get_chat_history');
            if (history && Array.isArray(history)) {
                chatHistory = history.map(h => ({
                    role: h.role,
                    content: h.content,
                    correction: h.correction,
                    audioBase64: h.audioBase64
                }));
            }
        } catch (e) {
            console.error("Failed to load chat history:", e);
        }
    }

    async function clearChat() {
        try {
            await invoke('clear_chat_history');
            chatHistory = [];
        } catch (e) {
            console.error("Failed to clear chat:", e);
        }
    }

    onMount(async () => {
        // Dynamically import the heavy libraries ONLY when the component mounts.
        // This hides them from SvelteKit's hover-preload mechanism.
        THREE = await import('three');
        timer = new THREE.Timer();

        const gltfModule = await import('three/examples/jsm/loaders/GLTFLoader.js');
        GLTFLoader = gltfModule.GLTFLoader;

        const vrmModule = await import('@pixiv/three-vrm');
        VRMLoaderPlugin = vrmModule.VRMLoaderPlugin;
        VRM = vrmModule.VRM;

        const vrmAnimModule = await import('@pixiv/three-vrm-animation');
        VRMAnimationLoaderPlugin = vrmAnimModule.VRMAnimationLoaderPlugin;
        createVRMAnimationClip = vrmAnimModule.createVRMAnimationClip;

        const wlipsyncModule = await import('wlipsync');
        createWLipSyncNode = wlipsyncModule.createWLipSyncNode;

        await loadTextbooks();
        await loadChatHistory();
        
        try {
            const curr: any = await invoke('get_curriculum', { language: settingsState.targetLanguage });
            activeThemeId = curr.active_theme_id;

            const currentTier = getTierFromXP(curr.total_xp);
            const todayStr = new Date().toDateString();
            const lastReviewPromptDate = localStorage.getItem('lastReviewPromptDate');

            if (currentTier > 1 && lastReviewPromptDate !== todayStr) {
                const pastTiers = CURRICULUM_TIERS.filter(t => t.level < currentTier);
                if (pastTiers.length > 0) {
                    const randomTier = pastTiers[Math.floor(Math.random() * pastTiers.length)];
                    const randomTheme = randomTier.themes[Math.floor(Math.random() * randomTier.themes.length)];
                    reviewThemeCandidate = randomTheme;
                    showReviewModal = true;
                    localStorage.setItem('lastReviewPromptDate', todayStr);
                }
            }
        } catch (e) {
            console.error("No curriculum found", e);
        }

        // Libraries are now ready for the effect block to take over
        libsLoaded = true;

        timeTracker.startTracking();

        const scenarioQuery = $page.url.searchParams.get('scenario');
        if (scenarioQuery) {
            const found = getScenarioById(scenarioQuery);
            if (found) {
                setTimeout(() => {
                    startRoleplay(found);
                }, 500);
            }
        }
    });

    $effect(() => {
        // 1. Initialize ThreeJS if it hasn't been yet
        if (libsLoaded && containerWidth > 0 && containerHeight > 0 && !renderer) {
            initThree();
            loadVRM(); 
        }

        // 2. React to dynamic height/width changes caused by toggling the handwriting panel or container shifts
        if (renderer && camera && containerWidth > 0 && containerHeight > 0) {
            camera.aspect = containerWidth / containerHeight;
            camera.updateProjectionMatrix();
            renderer.setSize(containerWidth, containerHeight, false);
        }
    });

    $effect(() => {
        // Trigger resize over the full duration of CSS height transitions (duration-300) when panel or viewMode toggles
        const _ = showHandwritingPanel;
        const __ = viewMode;
        if (typeof window !== 'undefined') {
            [0, 50, 100, 150, 200, 250, 300, 350, 400, 500].forEach((delay) => {
                setTimeout(() => {
                    if (handleResize) handleResize();
                    window.dispatchEvent(new Event('resize'));
                }, delay);
            });
        }
    });

    onDestroy(() => {
        timeTracker.flushTime();
        timeTracker.stopTracking();
        if (animationFrameId) cancelAnimationFrame(animationFrameId);
        if (renderer) renderer.dispose();
        if (handleResize) window.removeEventListener('resize', handleResize);
        if (resizeObserver) {
            resizeObserver.disconnect();
            resizeObserver = null;
        }
        stopMic(); // Ensure mic is released on unmount
    });

    async function initAudio() {
        if (audioContext) return;
        audioContext = new AudioContext();
    }

    async function initLipSync() {
        initTTSAudio();
        if (lipsyncNode) return;
        try {
            const profileRes = await fetch('/profile.json');
            if (!profileRes.ok) throw new Error('profile.json not found');
            const profile = await profileRes.json();
            // Validate that the profile has the required mfccs structure
            if (!profile.mfccs || !Array.isArray(profile.mfccs) || profile.mfccs.length === 0) {
                throw new Error('Invalid wlipsync profile: missing or empty mfccs array. Generate a valid profile using uLipSync in Unity.');
            }
            // Need audio context from tts module
            const { ttsAudioContext } = await import('$lib/tts');
            lipsyncNode = await createWLipSyncNode(ttsAudioContext, profile);
            setLipSyncNode(lipsyncNode);
        } catch (e) {
            console.warn("Could not load wlipsync profile, lip sync will not work:", e);
            lipsyncNode = undefined;
        }
    }

    // --- HANGUL DRAWING LOGIC ---
    function initDrawingCanvas() {
        if (!drawingCanvas) return;
        drawingCtx = drawingCanvas.getContext('2d', { willReadFrequently: true })!;
        clearDrawingCanvas();
    }

    function clearDrawingCanvas() {
        if (!drawingCtx) return;
        drawingCtx.fillStyle = '#ffffff';
        drawingCtx.fillRect(0, 0, drawingCanvas.width, drawingCanvas.height);
        drawingCtx.lineWidth = 14;
        drawingCtx.lineCap = 'round';
        drawingCtx.lineJoin = 'round';
        drawingCtx.strokeStyle = '#1a1a1a';
        allStrokes = [];
    }

    function getDrawingCoordinates(e: MouseEvent | TouchEvent) {
        const rect = drawingCanvas.getBoundingClientRect();
        const scaleX = drawingCanvas.width / rect.width;
        const scaleY = drawingCanvas.height / rect.height;
        if (e instanceof MouseEvent) {
            return { x: (e.clientX - rect.left) * scaleX, y: (e.clientY - rect.top) * scaleY };
        } else {
            return { x: (e.touches[0].clientX - rect.left) * scaleX, y: (e.touches[0].clientY - rect.top) * scaleY };
        }
    }

    function startDrawing(e: MouseEvent | TouchEvent) {
        isDrawingCanvas = true;
        const { x, y } = getDrawingCoordinates(e);
        currentStroke = [{ x, y }];
        
        drawingCtx.beginPath();
        drawingCtx.moveTo(x, y);
        e.preventDefault();
    }

    function draw(e: MouseEvent | TouchEvent) {
        if (!isDrawingCanvas) return;
        const { x, y } = getDrawingCoordinates(e);
        currentStroke.push({ x, y });
        
        drawingCtx.lineTo(x, y);
        drawingCtx.stroke();
        e.preventDefault();
    }

    function stopDrawing() {
        if (isDrawingCanvas) {
            drawingCtx.closePath();
            isDrawingCanvas = false;
            if (currentStroke.length > 0) {
                allStrokes.push([...currentStroke]);
            }
        }
    }

    function preprocessCanvas(): number[] {
        if (allStrokes.length === 0) return new Array(28 * 28).fill(0);

        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (const stroke of allStrokes) {
            for (const pt of stroke) {
                if (pt.x < minX) minX = pt.x;
                if (pt.x > maxX) maxX = pt.x;
                if (pt.y < minY) minY = pt.y;
                if (pt.y > maxY) maxY = pt.y;
            }
        }

        const bbWidth = maxX - minX;
        const bbHeight = maxY - minY;

        const ghostCanvas = document.createElement('canvas');
        ghostCanvas.width = 28;
        ghostCanvas.height = 28;
        const ghostCtx = ghostCanvas.getContext('2d')!;
        
        ghostCtx.fillStyle = '#000000';
        ghostCtx.fillRect(0, 0, 28, 28);

        const maxDim = Math.max(bbWidth, bbHeight);
        const scale = maxDim > 0 ? 20.0 / maxDim : 1;
        
        const scaledWidth = bbWidth * scale;
        const scaledHeight = bbHeight * scale;
        
        const dx = (28 - scaledWidth) / 2;
        const dy = (28 - scaledHeight) / 2;

        ghostCtx.strokeStyle = '#ffffff'; 
        ghostCtx.lineWidth = 3.5; 
        ghostCtx.lineCap = 'round';
        ghostCtx.lineJoin = 'round';

        for (const stroke of allStrokes) {
            if (stroke.length === 0) continue;
            ghostCtx.beginPath();
            
            const startX = ((stroke[0].x - minX) * scale) + dx;
            const startY = ((stroke[0].y - minY) * scale) + dy;
            ghostCtx.moveTo(startX, startY);

            for (let i = 1; i < stroke.length; i++) {
                const mapX = ((stroke[i].x - minX) * scale) + dx;
                const mapY = ((stroke[i].y - minY) * scale) + dy;
                ghostCtx.lineTo(mapX, mapY);
            }
            ghostCtx.stroke();
        }

        const finalData = ghostCtx.getImageData(0, 0, 28, 28).data;
        const finalGrid = new Array(28 * 28).fill(0);

        for (let i = 0; i < 28 * 28; i++) {
            const val = finalData[i * 4] / 255.0; 
            finalGrid[i] = val > 0.3 ? 255 : 0; 
        }

        return finalGrid;
    }

    async function recognizeStroke() {
        if (allStrokes.length === 0) return;
        isRecognizing = true;
        strokeStatusMsg = null;
        
        try {
            const pixels = preprocessCanvas();
            const pred = (await invoke('infer_character', {
                pixels,
                vocabId: 1,
                targetText: activeScript,
                script: activeScript,
            })) as string;
            
            const match = pred.match(/^(\S+)/);
            if (match) {
                const char = match[1];
                if (activeScript === 'korean') {
                    if (currentSlot === 'initial') {
                        if (INITIALS.includes(char)) {
                            blockInitial = char;
                            currentSlot = 'vowel';
                            strokeStatusMsg = `Initial: ${char}`;
                            clearDrawingCanvas();
                        } else {
                            strokeStatusMsg = `${char} not an initial`;
                        }
                    } else if (currentSlot === 'vowel') {
                        if (VOWELS.includes(char)) {
                            blockVowel = char;
                            currentSlot = 'final';
                            strokeStatusMsg = `Vowel: ${char}`;
                            clearDrawingCanvas();
                        } else {
                            strokeStatusMsg = `${char} not a vowel`;
                        }
                    } else if (currentSlot === 'final') {
                        if (FINALS.includes(char) && char !== '') {
                            blockFinal = char;
                            strokeStatusMsg = `Final: ${char}`;
                            clearDrawingCanvas();
                        } else {
                            strokeStatusMsg = `${char} not a final`;
                        }
                    }
                } else {
                    // Russian / Ukrainian Cyrillic
                    const formatted = isUppercase ? char.toUpperCase() : char.toLowerCase();
                    composedWord += formatted;
                    lastRecognizedLetter = formatted;
                    strokeStatusMsg = `+${formatted}`;
                    clearDrawingCanvas();
                }
            }
        } catch (e) {
            strokeStatusMsg = `Recognition failed: ${e}`;
        } finally {
            isRecognizing = false;
            setTimeout(() => { if (strokeStatusMsg) strokeStatusMsg = null; }, 2500);
        }
    }

    function appendLetter(char: string) {
        const formatted = isUppercase ? char.toUpperCase() : char.toLowerCase();
        composedWord += formatted;
        lastRecognizedLetter = formatted;
    }

    function backspaceWord() {
        if (composedWord.length > 0) {
            composedWord = composedWord.slice(0, -1);
        }
    }

    function clearWord() {
        composedWord = '';
        lastRecognizedLetter = null;
        clearDrawingCanvas();
        strokeStatusMsg = null;
    }

    function commitWord() {
        if (composedWord.trim()) {
            currentInput += (currentInput.length > 0 && !currentInput.endsWith(' ') ? ' ' : '') + composedWord;
            clearWord();
        }
    }

    function clearHangulBlock() {
        blockInitial = null;
        blockVowel = null;
        blockFinal = null;
        currentSlot = 'initial';
        clearDrawingCanvas();
        strokeStatusMsg = null;
    }

    function commitHangulBlock() {
        if (composedHangul) {
            currentInput += composedHangul;
            clearHangulBlock();
        }
    }

    // --- VAD & ASR LOGIC ---

    async function toggleMic() {
        if (isMicActive) {
            await stopMic();
        } else {
            await startMic();
        }
    }

    async function startMic() {
        try {
            micStream = await navigator.mediaDevices.getUserMedia({ 
                audio: {
                    echoCancellation: false,
                    noiseSuppression: false,
                    autoGainControl: false
                } 
            });
            vadAudioCtx = new AudioContext({ sampleRate: 16000 });
            audioProcessor = vadAudioCtx.createScriptProcessor(4096, 1, 1);
            const source = vadAudioCtx.createMediaStreamSource(micStream);
            
            source.connect(audioProcessor);
            const gainNode = vadAudioCtx.createGain();
            gainNode.gain.value = 0;
            audioProcessor.connect(gainNode);
            gainNode.connect(vadAudioCtx.destination);
            
            audioBuffers = [];
            recordingLength = 0;
            vadState = 'speaking';
            isMicActive = true;
            
            audioProcessor.onaudioprocess = (e) => {
                if (vadState === 'speaking') {
                    const inputData = e.inputBuffer.getChannelData(0);
                    audioBuffers.push(new Float32Array(inputData));
                    recordingLength += inputData.length;
                }
            };
        } catch (err: any) {
            console.error("Microphone access denied or failed", err);
            toast.error("Could not access microphone: " + (err.message || err.name || "Unknown error"));
        }
    }

    async function stopMic() {
        if (!isMicActive) return;
        isMicActive = false;
        vadState = 'processing';
        
        if (audioProcessor) {
            audioProcessor.disconnect();
            audioProcessor = null;
        }
        if (micStream) micStream.getTracks().forEach(t => t.stop());
        
        await processAudio();
        
        if (vadAudioCtx) {
            vadAudioCtx.close();
            vadAudioCtx = null;
        }
        vadState = 'inactive';
    }

    async function processAudio() {
        if (recordingLength === 0) {
            return;
        }

        const audioBlob = exportWAV(audioBuffers, recordingLength, vadAudioCtx!.sampleRate);
        audioBuffers = []; 
        recordingLength = 0;
        
        const isLitert = settingsState.activeModel.includes('litert');
        if (isLitert) {
            try {
                const reader = new FileReader();
                reader.readAsDataURL(audioBlob);
                reader.onloadend = async () => {
                    const base64 = (reader.result as string).split(',')[1];
                    await sendMessage(base64);
                };
            } catch (e: any) {
                console.error("LiteRT Audio Error:", e);
                toast.error("LiteRT Audio Error: " + (e.message || e));
            }
        } else {
            const formData = new FormData();
            formData.append("file", audioBlob, "speech.wav");
            formData.append("model", "whisper-1");

            try {
                const asrUrl = settingsState.asrServerUrl || 'http://10.0.0.58:8000/v1/audio/transcriptions';
                const response = await fetch(asrUrl, {
                    method: "POST",
                    body: formData
                });
                
                if (!response.ok) throw new Error("ASR request failed");
                
                const data = await response.json();
                const text = data.text?.trim();
                
                if (text && text.length > 1 && !text.includes("Thank you for watching")) {
                    currentInput = text;
                    await sendMessage(); 
                }
            } catch (e: any) {
                console.error("ASR Error:", e);
                toast.error("ASR Error: " + (e.message || e));
            }
        }
    }

    // --- WAV ENCODING UTILITIES ---
    function exportWAV(buffers: Float32Array[], length: number, sampleRate: number) {
        const buffer = new Float32Array(length);
        let offset = 0;
        for (let i = 0; i < buffers.length; i++) {
            buffer.set(buffers[i], offset);
            offset += buffers[i].length;
        }
        const dataView = encodeWAV(buffer, sampleRate);
        return new Blob([dataView], { type: 'audio/wav' });
    }

    function encodeWAV(samples: Float32Array, sampleRate: number) {
        const buffer = new ArrayBuffer(44 + samples.length * 2);
        const view = new DataView(buffer);
        writeString(view, 0, 'RIFF');
        view.setUint32(4, 36 + samples.length * 2, true);
        writeString(view, 8, 'WAVE');
        writeString(view, 12, 'fmt ');
        view.setUint32(16, 16, true);
        view.setUint16(20, 1, true);
        view.setUint16(22, 1, true);
        view.setUint32(24, sampleRate, true);
        view.setUint32(28, sampleRate * 2, true);
        view.setUint16(32, 2, true);
        view.setUint16(34, 16, true);
        writeString(view, 36, 'data');
        view.setUint32(40, samples.length * 2, true);
        floatTo16BitPCM(view, 44, samples);
        return view;
    }

    function writeString(view: DataView, offset: number, string: string) {
        for (let i = 0; i < string.length; i++) {
            view.setUint8(offset + i, string.charCodeAt(i));
        }
    }

    function floatTo16BitPCM(output: DataView, offset: number, input: Float32Array) {
        for (let i = 0; i < input.length; i++, offset += 2) {
            let s = Math.max(-1, Math.min(1, input[i]));
            output.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
        }
    }

    function initThree() {
        scene = new THREE.Scene();
        scene.background = new THREE.Color('#0a0a0a');

        const light = new THREE.DirectionalLight(0xffffff, 1.5);
        light.position.set(1, 1, 1).normalize();
        scene.add(light);
        
        const ambient = new THREE.AmbientLight(0x404040, 1.0);
        scene.add(ambient);

        const initWidth = Math.max(canvasContainer.clientWidth, 1);
        const initHeight = Math.max(canvasContainer.clientHeight, 1);
        camera = new THREE.PerspectiveCamera(30.0, initWidth / initHeight, 0.1, 20.0);
        camera.position.set(0.0, 1.4, 2.0);

        renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
        renderer.setPixelRatio(window.devicePixelRatio);
        renderer.setSize(initWidth, initHeight, false);
        renderer.domElement.style.width = '100%';
        renderer.domElement.style.height = '100%';
        renderer.domElement.style.display = 'block';
        canvasContainer.appendChild(renderer.domElement);

        handleResize = () => {
            if (!canvasContainer || !camera || !renderer) return;
            const width = canvasContainer.clientWidth;
            const height = canvasContainer.clientHeight;
            if (width <= 0 || height <= 0) return;
            camera.aspect = width / height;
            camera.updateProjectionMatrix();
            renderer.setPixelRatio(window.devicePixelRatio);
            renderer.setSize(width, height, false);
        };
        window.addEventListener('resize', handleResize);

        if (typeof ResizeObserver !== 'undefined' && canvasContainer) {
            resizeObserver = new ResizeObserver(() => {
                if (handleResize) handleResize();
            });
            resizeObserver.observe(canvasContainer);
        }

        const animate = (timestamp: number) => {
            animationFrameId = requestAnimationFrame(animate);
            timer.update(timestamp);
            const delta = timer.getDelta();
            
            if (mixer) mixer.update(delta);
            
            // Lip Sync WebAudio updating (only while speaking)
            if (currentVrm && lipsyncNode && isSpeaking) {
                const weights = lipsyncNode.weights; 
                const expressionManager = currentVrm.expressionManager;
                if (expressionManager && weights) {
                    expressionManager.setValue('aa', weights['A'] || 0);
                    expressionManager.setValue('ih', weights['I'] || 0);
                    expressionManager.setValue('ou', weights['U'] || 0);
                    expressionManager.setValue('ee', weights['E'] || 0);
                    expressionManager.setValue('oh', weights['O'] || 0);
                }
            }

            if (currentVrm) currentVrm.update(delta);
            renderer.render(scene, camera);
        };
        requestAnimationFrame(animate);
    }

    async function preloadAnimations() {
        if (!currentVrm || !mixer) return;
        const loader = new GLTFLoader();
        loader.register((parser: any) => new VRMAnimationLoaderPlugin(parser));

        const animFiles: Record<string, string> = {
            'idle': '/vrm/idle_loop.vrma',
            'shrug': '/vrm/VRMA_03.vrma',
            'greet': '/vrm/VRMA_02.vrma',
            'peace': '/vrm/VRMA_03.vrma',
            'shoot': '/vrm/VRMA_04.vrma',
            'spin': '/vrm/VRMA_05.vrma',
            'pose': '/vrm/VRMA_06.vrma',
            'squat': '/vrm/VRMA_07.vrma',
            'full': '/vrm/VRMA_01.vrma'
        };

        // Pre-fetch all animations into memory instantly
        for (const [code, file] of Object.entries(animFiles)) {
            loader.load(file, (gltf: any) => {
                const vrmAnimations = gltf.userData.vrmAnimations;
                if (vrmAnimations && vrmAnimations.length > 0) {
                    const clip = createVRMAnimationClip(vrmAnimations[0], currentVrm!);
                    animationsMap.set(code, clip);

                    // Start the idle loop as soon as it enters the map
                    if (code === 'idle') {
                        idleAction = mixer.clipAction(clip);
                        idleAction.play();
                    }
                }
            });
        }
    }

    async function loadVRM(modelName?: string) {
        const targetModel = modelName || settingsState.activeVrm || 'avatar.vrm';
        if (currentVrm && scene) {
            scene.remove(currentVrm.scene);
            currentVrm = null;
        }
        isLoading = true;
        currentLoadedVrm = targetModel;

        const loader = new GLTFLoader();
        loader.register((parser: any) => new VRMLoaderPlugin(parser));
        loader.register((parser: any) => new VRMAnimationLoaderPlugin(parser));

        loader.load(
            '/vrm/' + targetModel,
            (gltf: any) => {
                const vrm = gltf.userData.vrm as any;
                if (scene) scene.add(vrm.scene);
                currentVrm = vrm;
                vrm.scene.rotation.y = Math.PI;

                mixer = new THREE.AnimationMixer(vrm.scene);
                preloadAnimations(); // Preload all animations into the cache map
                isLoading = false;
            },
            undefined,
            (error: ErrorEvent) => {
                console.error(error);
                isLoading = false;
            }
        );
    }

    async function startRoleplay(scenario: RoleplayPersona) {
        selectScenario(scenario);

        if (scenario.vrmModel && currentLoadedVrm !== scenario.vrmModel && scene) {
            loadVRM(scenario.vrmModel);
        }

        const greeting = getScenarioInitialGreeting(scenario, settingsState.targetLanguage);

        const welcomeMsg = { role: 'assistant', content: greeting.target };
        chatHistory = [...chatHistory, welcomeMsg];
        invoke('save_chat_message', {
            role: welcomeMsg.role,
            content: welcomeMsg.content,
            correction: null,
            audioBase64: null
        }).catch(e => console.error(e));

        await tick();
        if (chatScrollContainer) {
            chatScrollContainer.scrollTo({ top: chatScrollContainer.scrollHeight, behavior: 'smooth' });
        }

        generateAndPlayTTS(greeting.target);
    }

    function useStarterPhrase(phraseText: string) {
        currentInput = phraseText;
        if (chatInputRef) {
            chatInputRef.focus();
            chatInputRef.style.height = 'auto';
            chatInputRef.style.height = chatInputRef.scrollHeight + 'px';
        }
    }

    function playAnim(animCode: string) {
        if (!currentVrm || !mixer) return;

        let code = animCode.toLowerCase();
        if (!animationsMap.has(code)) code = 'pose'; // Fallback

        const clip = animationsMap.get(code);
        if (!clip) return;

        // If another action is already playing, fade it out smoothly
        if (activeAction) {
            activeAction.fadeOut(0.2);
        }

        activeAction = mixer.clipAction(clip);
        activeAction.setLoop(THREE.LoopOnce, 1);
        activeAction.clampWhenFinished = true;

        // Smoothly blend from the idle loop into the new action
        if (idleAction) {
            activeAction.crossFadeFrom(idleAction, 0.2, false);
        }

        activeAction.reset().fadeIn(0.2).play();

        // Listen for completion to smoothly blend back to idle
        const onFinished = (e: any) => {
            if (e.action === activeAction) {
                mixer.removeEventListener('finished', onFinished);
                if (idleAction) {
                    idleAction.reset().fadeIn(0.2).play();
                    activeAction.fadeOut(0.2);
                }
                activeAction = null;
            }
        };
        mixer.addEventListener('finished', onFinished);
    }

    function resetMouth() {
        if (currentVrm && currentVrm.expressionManager) {
            ['aa', 'ih', 'ou', 'ee', 'oh'].forEach(vowel => {
                currentVrm.expressionManager.setValue(vowel, 0);
            });
        }
    }

    async function generateAndPlayTTS(text: string) {
        if (muteTts) return;
        await initLipSync();
        isSpeaking = true; 
        
        await playSmartTTS(text, settingsState.ttsServerUrl, (animCode) => {
            playAnim(animCode); 
        }, settingsState.targetLanguage);
        
        isSpeaking = false; 
        resetMouth();       
    }

    async function sendMessage(audioBase64?: string) {
        if (!currentInput.trim() && !audioBase64) return;

        let displayInput = currentInput.trim();
        if (!displayInput && audioBase64) {
            displayInput = "🎤 [Audio Message]";
        }

        let newMsg = { role: 'user', content: displayInput, audioBase64: audioBase64 };
        chatHistory = [...chatHistory, newMsg];
        invoke('save_chat_message', {
            role: newMsg.role,
            content: newMsg.content,
            correction: null,
            audioBase64: newMsg.audioBase64 || null
        }).catch(e => console.error(e));
        
        currentInput = '';
        isChatting = true;
        
        if (chatInputRef) {
            chatInputRef.style.height = 'auto'; // Reset auto-resize height
        }

        if (audioBase64) {
            setTimeout(() => chatInputRef?.blur(), 10);
        } else if (viewMode === 'chat') {
            setTimeout(() => chatInputRef?.focus({ preventScroll: true }), 10);
        } else if (viewMode === 'split' && window.innerWidth < 768) {
            setTimeout(() => chatInputRef?.blur(), 10);
        }

        await tick();
        if (chatScrollContainer) {
            chatScrollContainer.scrollTop = chatScrollContainer.scrollHeight;
        }

        try {
            let audioCount = 0;
            const historyPayload = chatHistory.slice().reverse().map(h => {
                let msg: any = { role: h.role, content: h.content };
                if (h.audioBase64 && audioCount < 2) {
                    msg.audio_base64 = h.audioBase64;
                    audioCount++;
                }
                return msg;
            }).reverse();

            let targetTheme = roleplayState.activeScenario ? null : (mapFollowMode ? activeThemeId : null);
            let targetSubtheme = null;
            if (!roleplayState.activeScenario) {
                try {
                    const curriculum: any = await invoke('get_curriculum', { language: settingsState.targetLanguage });
                    const tier = getTierFromXP(curriculum.total_xp || 0);
                    const randomTopic = getRandomThemeAndSubthemeForTier(tier);
                    
                    if (!mapFollowMode) {
                        targetTheme = randomTopic.theme;
                    }
                    targetSubtheme = randomTopic.subtheme;
                } catch(e) {
                    console.error("Failed to fetch tier for avatar chat:", e);
                }
            }

            const response = (await invoke('chat_with_avatar', {
                history: historyPayload,
                model: settingsState.activeModel,
                language: settingsState.targetLanguage,
                activeTextbook: activeTextbook,
                activePage: activePage,
                activeTheme: targetTheme,
                activeSubtheme: targetSubtheme,
                audioBase64: audioBase64 || null,
                roleplayScenario: roleplayState.activeScenario ? roleplayState.activeScenario.scenarioPrompt : null
            })) as { response: string; idealized_correction?: string; context_summary?: string };

            if (response.idealized_correction && response.idealized_correction !== "null" && response.idealized_correction.trim() !== "") {
                chatHistory[chatHistory.length - 1].correction = response.idealized_correction;
                // Note: Updating existing row correction is not implemented, but not critical
            }

            if (response.context_summary) {
                const lastUserMsg = chatHistory[chatHistory.length - 1];
                chatHistory = [
                    { role: 'system', content: `Context Compressed: ${response.context_summary}` },
                    lastUserMsg,
                    { role: 'assistant', content: response.response }
                ];
                
                try {
                    await invoke('clear_chat_history');
                    for (const msg of chatHistory) {
                        await invoke('save_chat_message', {
                            role: msg.role,
                            content: msg.content,
                            correction: msg.correction || null,
                            audioBase64: msg.audioBase64 || null
                        });
                    }
                } catch (e) { console.error("Failed to sync summary", e); }
            } else {
                let newMsg = { role: 'assistant', content: response.response };
                chatHistory = [...chatHistory, newMsg];
                invoke('save_chat_message', {
                    role: newMsg.role,
                    content: newMsg.content,
                    correction: null,
                    audioBase64: null
                }).catch(e => console.error(e));
            }
            
            awardXP(15, 'avatar', roleplayState.activeScenario ? 'Roleplay Turn' : 'Avatar Chat', true);

            await tick();
            if (chatScrollContainer) {
                chatScrollContainer.scrollTo({ top: chatScrollContainer.scrollHeight, behavior: 'smooth' });
            }

            await generateAndPlayTTS(response.response);

        } catch (e) {
            console.error('Chat failed:', e);
            let errorMsg = { role: 'assistant', content: 'Sorry, I encountered an error. ' + e };
            chatHistory = [...chatHistory, errorMsg];
            // Don't save error messages to history to prevent permanent pollution
        } finally {
            isChatting = false;
        }
    }
</script>

<div bind:this={rootScrollContainer} class="h-full w-full flex flex-col md:flex-row p-2 md:p-6 gap-2 md:gap-6 max-w-7xl mx-auto relative overflow-hidden">
    {#snippet viewModeControls()}
        <!-- Desktop view -->
        <div class="hidden md:flex items-center bg-zinc-900/80 backdrop-blur-md rounded-xl p-1 border border-zinc-700 shadow-lg">
            <button onclick={() => setViewMode('split')} class="px-3 py-1 text-sm font-medium rounded-lg transition-colors {viewMode === 'split' ? 'bg-zinc-700 text-yellow-200' : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800'}">Split</button>
            <button onclick={() => setViewMode('avatar')} class="px-3 py-1 text-sm font-medium rounded-lg transition-colors {viewMode === 'avatar' ? 'bg-zinc-700 text-yellow-200' : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800'}">Avatar</button>
            <button onclick={() => setViewMode('chat')} class="px-3 py-1 text-sm font-medium rounded-lg transition-colors {viewMode === 'chat' ? 'bg-zinc-700 text-yellow-200' : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800'}">Chat</button>
        </div>

        <!-- Mobile view -->
        <div class="md:hidden">
            <div class="relative bg-zinc-900/80 backdrop-blur-md rounded-xl border border-zinc-700 shadow-lg">
                <select 
                    class="appearance-none bg-transparent py-2 pl-3 pr-8 text-sm font-medium text-yellow-200 focus:outline-none focus:ring-2 focus:ring-yellow-200/50 rounded-xl cursor-pointer"
                    value={viewMode}
                    onchange={(e) => setViewMode(e.currentTarget.value as any)}
                >
                    <option value="split" class="bg-zinc-900 text-zinc-200">Split</option>
                    <option value="avatar" class="bg-zinc-900 text-zinc-200">Avatar</option>
                    <option value="chat" class="bg-zinc-900 text-zinc-200">Chat</option>
                </select>
                <div class="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-zinc-400">
                    <svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"></path></svg>
                </div>
            </div>
        </div>
    {/snippet}

    {#if showReviewModal && reviewThemeCandidate}
        <div class="absolute inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm rounded-3xl p-4">
            <div class="bg-zinc-900 border border-zinc-700 rounded-3xl p-8 max-w-md shadow-2xl text-center">
                <div class="w-16 h-16 bg-purple-500/20 text-purple-300 rounded-full flex items-center justify-center mx-auto mb-4 text-3xl">
                    🧠
                </div>
                <h2 class="text-2xl font-bold text-zinc-100 mb-2">Daily Review Time!</h2>
                <p class="text-zinc-400 mb-6">Would you like to do a quick review session covering <strong class="text-yellow-200">"{reviewThemeCandidate.name}"</strong> before continuing your main curriculum?</p>
                <div class="flex gap-4 justify-center">
                    <button 
                        class="px-6 py-3 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-bold rounded-xl transition-colors"
                        onclick={() => showReviewModal = false}
                    >
                        Skip
                    </button>
                    <button 
                        class="px-6 py-3 bg-purple-600 hover:bg-purple-500 text-white font-bold rounded-xl transition-colors shadow-lg"
                        onclick={() => {
                            activeThemeId = reviewThemeCandidate!.id;
                            mapFollowMode = true;
                            showReviewModal = false;
                        }}
                    >
                        Yes, Let's Review
                    </button>
                </div>
            </div>
        </div>
    {/if}

    <!-- Roleplay Scenario & Persona Selector Modal -->
    {#if roleplayState.isSelectorOpen}
        <div class="absolute inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md p-3 sm:p-6 overflow-y-auto">
            <div class="bg-zinc-900 border border-zinc-700/80 rounded-3xl max-w-4xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
                <!-- Modal Header -->
                <div class="p-5 sm:p-6 border-b border-zinc-800 bg-zinc-950/60 flex items-center justify-between shrink-0">
                    <div class="flex items-center gap-3">
                        <div class="w-12 h-12 rounded-2xl bg-yellow-400/10 border border-yellow-400/20 flex items-center justify-center text-2xl shadow-[0_0_15px_rgba(253,253,150,0.15)]">
                            🎭
                        </div>
                        <div class="flex flex-col">
                            <h2 class="text-xl sm:text-2xl font-black text-zinc-100 flex items-center gap-2">
                                Situational Roleplay & Personas
                            </h2>
                            <p class="text-xs sm:text-sm text-zinc-400">
                                Practice realistic conversations in {settingsState.targetLanguage} with AI personas tailored to your skill level.
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onclick={() => roleplayState.isSelectorOpen = false}
                        class="p-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-zinc-100 transition-colors"
                        title="Close Modal"
                    >
                        ✕
                    </button>
                </div>

                <!-- Category Navigation -->
                <div class="px-5 py-3 border-b border-zinc-800 bg-zinc-900/80 flex items-center gap-2 overflow-x-auto scrollbar-none shrink-0">
                    <button
                        type="button"
                        onclick={() => scenarioCategory = 'all'}
                        class="px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 {scenarioCategory === 'all' ? 'bg-yellow-200 text-zinc-900 shadow-md' : 'bg-zinc-800/80 text-zinc-400 hover:text-zinc-200 hover:bg-zinc-700'}"
                    >
                        All Scenarios ({ROLEPLAY_SCENARIOS.length})
                    </button>
                    <button
                        type="button"
                        onclick={() => scenarioCategory = 'dining'}
                        class="px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 flex items-center gap-1.5 {scenarioCategory === 'dining' ? 'bg-yellow-200 text-zinc-900 shadow-md' : 'bg-zinc-800/80 text-zinc-400 hover:text-zinc-200 hover:bg-zinc-700'}"
                    >
                        <span>☕</span> Dining & Food
                    </button>
                    <button
                        type="button"
                        onclick={() => scenarioCategory = 'shopping'}
                        class="px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 flex items-center gap-1.5 {scenarioCategory === 'shopping' ? 'bg-yellow-200 text-zinc-900 shadow-md' : 'bg-zinc-800/80 text-zinc-400 hover:text-zinc-200 hover:bg-zinc-700'}"
                    >
                        <span>🏷️</span> Shopping & Market
                    </button>
                    <button
                        type="button"
                        onclick={() => scenarioCategory = 'travel'}
                        class="px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 flex items-center gap-1.5 {scenarioCategory === 'travel' ? 'bg-yellow-200 text-zinc-900 shadow-md' : 'bg-zinc-800/80 text-zinc-400 hover:text-zinc-200 hover:bg-zinc-700'}"
                    >
                        <span>🏨</span> Travel & Transit
                    </button>
                    <button
                        type="button"
                        onclick={() => scenarioCategory = 'services'}
                        class="px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 flex items-center gap-1.5 {scenarioCategory === 'services' ? 'bg-yellow-200 text-zinc-900 shadow-md' : 'bg-zinc-800/80 text-zinc-400 hover:text-zinc-200 hover:bg-zinc-700'}"
                    >
                        <span>💊</span> Health & Services
                    </button>
                    <button
                        type="button"
                        onclick={() => scenarioCategory = 'custom'}
                        class="px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 flex items-center gap-1.5 {scenarioCategory === 'custom' ? 'bg-yellow-200 text-zinc-900 shadow-md' : 'bg-zinc-800/80 text-zinc-400 hover:text-zinc-200 hover:bg-zinc-700'}"
                    >
                        <span>✨</span> Custom Scenario
                    </button>
                </div>

                <!-- Modal Body (Scenario Cards or Custom Form) -->
                <div class="p-5 sm:p-6 overflow-y-auto flex-1 space-y-4">
                    {#if scenarioCategory === 'custom'}
                        <!-- Custom Scenario Builder Form -->
                        <div class="bg-zinc-950/70 border border-zinc-800 p-6 rounded-2xl flex flex-col gap-4">
                            <div>
                                <h3 class="text-lg font-bold text-zinc-100 flex items-center gap-2">
                                    <span>✨</span> Design Your Custom Roleplay
                                </h3>
                                <p class="text-xs text-zinc-400 mt-0.5">
                                    Create any conversation scenario (e.g. Job Interview, Renting a Car, Art Gallery, Train Ticket Desk).
                                </p>
                            </div>

                            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div class="flex flex-col gap-1.5">
                                    <label for="custom-title-input" class="text-xs font-semibold text-zinc-300">Scenario Title</label>
                                    <input 
                                        id="custom-title-input"
                                        type="text" 
                                        bind:value={roleplayState.customTitle}
                                        placeholder="e.g. Vintage Bookstore" 
                                        class="bg-zinc-900 border border-zinc-700 rounded-xl px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:border-yellow-200/50"
                                    />
                                </div>
                                <div class="flex flex-col gap-1.5">
                                    <label for="custom-role-input" class="text-xs font-semibold text-zinc-300">Persona Name & Role</label>
                                    <input 
                                        id="custom-role-input"
                                        type="text" 
                                        bind:value={roleplayState.customRole}
                                        placeholder="e.g. Julian • Passionate Bookseller" 
                                        class="bg-zinc-900 border border-zinc-700 rounded-xl px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:border-yellow-200/50"
                                    />
                                </div>
                            </div>

                            <div class="flex flex-col gap-1.5">
                                <label for="custom-setting-input" class="text-xs font-semibold text-zinc-300">Setting / Environment</label>
                                <input 
                                    id="custom-setting-input"
                                    type="text" 
                                    bind:value={roleplayState.customSetting}
                                    placeholder="e.g. A dusty secondhand bookstore in central Paris with antique posters." 
                                    class="bg-zinc-900 border border-zinc-700 rounded-xl px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:border-yellow-200/50"
                                />
                            </div>

                            <div class="flex flex-col gap-1.5">
                                <label for="custom-prompt-input" class="text-xs font-semibold text-zinc-300">AI Persona Instructions & Behavior</label>
                                <textarea 
                                    id="custom-prompt-input"
                                    bind:value={roleplayState.customPrompt}
                                    rows="3"
                                    placeholder="e.g. Greet the customer warmly, ask what genres they enjoy, recommend rare poetry or novels, discuss prices, and recommend a nearby bakery."
                                    class="bg-zinc-900 border border-zinc-700 rounded-xl px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:border-yellow-200/50 resize-none"
                                ></textarea>
                            </div>

                            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div class="flex flex-col gap-1.5">
                                    <label for="custom-greeting-input" class="text-xs font-semibold text-zinc-300">Opening Greeting</label>
                                    <input 
                                        id="custom-greeting-input"
                                        type="text" 
                                        bind:value={roleplayState.customGreeting}
                                        placeholder="e.g. Bonjour ! Bienvenue dans ma librairie. Cherchez-vous un livre particulier ?" 
                                        class="bg-zinc-900 border border-zinc-700 rounded-xl px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:border-yellow-200/50"
                                    />
                                </div>
                                <div class="flex flex-col gap-1.5">
                                    <span class="text-xs font-semibold text-zinc-300">Avatar 3D Model</span>
                                    <div class="flex gap-2">
                                        <button
                                            type="button"
                                            onclick={() => roleplayState.customVrm = 'avatar.vrm'}
                                            class="flex-1 py-2 rounded-xl text-xs font-semibold border transition-all {roleplayState.customVrm === 'avatar.vrm' ? 'bg-yellow-200 text-zinc-900 border-yellow-200' : 'bg-zinc-900 text-zinc-400 border-zinc-700'}"
                                        >
                                            Avatar (Female)
                                        </button>
                                        <button
                                            type="button"
                                            onclick={() => roleplayState.customVrm = 'man.vrm'}
                                            class="flex-1 py-2 rounded-xl text-xs font-semibold border transition-all {roleplayState.customVrm === 'man.vrm' ? 'bg-yellow-200 text-zinc-900 border-yellow-200' : 'bg-zinc-900 text-zinc-400 border-zinc-700'}"
                                        >
                                            Man (Male)
                                        </button>
                                    </div>
                                </div>
                            </div>

                            <button
                                type="button"
                                onclick={() => {
                                    const custom = createCustomScenario();
                                    startRoleplay(custom);
                                }}
                                class="mt-2 w-full py-3 rounded-xl bg-yellow-200 hover:bg-yellow-300 text-zinc-900 font-bold transition-all shadow-md flex items-center justify-center gap-2"
                            >
                                <span>🚀</span> Launch Custom Roleplay
                            </button>
                        </div>
                    {:else}
                        <!-- Scenarios Grid -->
                        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {#each filteredScenarios as scenario}
                                {@const isActive = roleplayState.activeScenario?.id === scenario.id}
                                <div class="relative bg-zinc-950/80 border {isActive ? 'border-yellow-300/80 shadow-[0_0_20px_rgba(253,253,150,0.1)]' : 'border-zinc-800 hover:border-zinc-700'} rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4 transition-all">
                                    <div class="flex flex-col gap-3">
                                        <div class="flex items-start justify-between gap-2">
                                            <div class="flex items-center gap-3">
                                                <div class="w-12 h-12 rounded-2xl flex items-center justify-center text-2xl border {scenario.color}">
                                                    {scenario.icon}
                                                </div>
                                                <div class="flex flex-col">
                                                    <h3 class="text-base sm:text-lg font-bold text-zinc-100 flex items-center gap-2">
                                                        {scenario.title}
                                                    </h3>
                                                    <span class="text-xs text-yellow-200/90 font-medium">
                                                        {scenario.personaName} • {scenario.role}
                                                    </span>
                                                </div>
                                            </div>

                                            <div class="flex items-center gap-1.5 shrink-0">
                                                <span class="px-2 py-0.5 rounded-full text-[10px] font-bold border {scenario.badgeColor}">
                                                    {scenario.difficulty}
                                                </span>
                                                {#if isActive}
                                                    <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-yellow-400 text-zinc-950">
                                                        Active
                                                    </span>
                                                {/if}
                                            </div>
                                        </div>

                                        <p class="text-xs text-zinc-400 leading-relaxed">
                                            {scenario.summary}
                                        </p>

                                        <div class="bg-zinc-900/70 p-2.5 rounded-xl border border-zinc-800/80 text-[11px] text-zinc-400 flex flex-col gap-1">
                                            <span class="font-semibold text-zinc-300 uppercase tracking-wider text-[10px]">Key Practice Goals:</span>
                                            <ul class="list-disc list-inside space-y-0.5 text-zinc-400">
                                                {#each scenario.objectives.slice(0, 3) as obj}
                                                    <li class="truncate">{obj.description}</li>
                                                {/each}
                                            </ul>
                                        </div>
                                    </div>

                                    <div class="pt-3 border-t border-zinc-800/80 flex items-center justify-between gap-2">
                                        <span class="text-[11px] text-zinc-500 flex items-center gap-1">
                                            <span>Avatar:</span>
                                            <strong class="text-zinc-400">{scenario.vrmModel === 'man.vrm' ? 'Male Model' : 'Female Model'}</strong>
                                        </span>

                                        <button
                                            type="button"
                                            onclick={() => {
                                                startRoleplay(scenario);
                                                roleplayState.isSelectorOpen = false;
                                            }}
                                            class="px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 {isActive ? 'bg-zinc-800 text-yellow-300 hover:bg-zinc-700' : 'bg-yellow-200 hover:bg-yellow-300 text-zinc-900 shadow-md hover:scale-[1.02] active:scale-[0.98]'}"
                                        >
                                            <span>{isActive ? 'Restart Scene' : 'Start Roleplay'}</span>
                                            <span>→</span>
                                        </button>
                                    </div>
                                </div>
                            {/each}
                        </div>
                    {/if}
                </div>

                <!-- Modal Footer / Free Conversation Option -->
                <div class="p-4 border-t border-zinc-800 bg-zinc-950/60 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs shrink-0">
                    <div class="flex items-center gap-2 text-zinc-400">
                        <span>💬</span>
                        <span>Prefer freeform practice without situational constraints?</span>
                    </div>

                    <button
                        type="button"
                        onclick={() => {
                            clearScenario();
                            roleplayState.isSelectorOpen = false;
                        }}
                        class="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-yellow-200 border border-zinc-700 transition-colors font-medium whitespace-nowrap"
                    >
                        Free Conversation Mode
                    </button>
                </div>
            </div>
        </div>
    {/if}

    {#if isLoading}
        <div class="absolute inset-0 z-50 flex flex-col items-center justify-center bg-zinc-950/80 backdrop-blur-sm rounded-3xl m-6">
            <div class="w-16 h-16 border-4 border-yellow-200 border-t-transparent rounded-full animate-spin"></div>
            <p class="mt-4 text-yellow-200 font-bold tracking-widest uppercase">Initializing Canvas...</p>
        </div>
    {/if}

    <div class="shrink-0 min-w-0 {viewMode === 'avatar' ? 'flex-1 h-full' : (showHandwritingPanel ? 'h-[22vh]' : 'h-[40vh]')} md:h-auto md:flex-1 flex flex-col gap-2 md:gap-6 min-h-0 transition-all duration-300 {viewMode === 'chat' ? 'hidden' : ''}">
        <div class="flex-1 bg-zinc-900 rounded-3xl overflow-hidden border border-zinc-800 shadow-2xl relative {activeTextbook ? 'max-h-[50%]' : ''}">
            <div bind:this={canvasContainer} bind:clientWidth={containerWidth} bind:clientHeight={containerHeight} class="w-full h-full"></div>
            <div class="absolute top-4 left-4 flex items-center gap-4">
                <div class="flex items-center gap-3 bg-zinc-950/50 p-2 rounded-xl backdrop-blur-md border border-zinc-800/50">
                    <div class="h-3 w-3 rounded-full {currentVrm ? 'bg-green-500 shadow-[0_0_10px_#22c55e]' : 'bg-yellow-200 animate-pulse'}"></div>
                    <span class="text-xs font-medium text-zinc-400 hidden sm:inline">{currentVrm ? 'Ready' : 'Loading...'}</span>
                </div>
                
                <select 
                    class="bg-zinc-800 text-xs border border-zinc-700 text-zinc-300 rounded-lg px-2 py-1 focus:outline-none focus:border-yellow-200/50 cursor-pointer"
                    onchange={(e) => setPlaybackRate(parseFloat(e.currentTarget.value))}
                >
                    <option value="1.0">1.0x Speed</option>
                    <option value="0.75">0.75x Speed</option>
                    <option value="0.5">0.5x Speed</option>
                </select>
            </div>
            
            <div class="absolute top-4 right-4 z-50">
                {@render viewModeControls()}
            </div>
            
            {#if viewMode === 'avatar'}
                <div class="absolute bottom-8 left-1/2 -translate-x-1/2 z-10 flex gap-4">
                    {#if isChatting}
                        <div class="absolute -top-10 left-1/2 -translate-x-1/2 flex items-center gap-2 bg-zinc-900/80 backdrop-blur-md px-4 py-2 rounded-full border border-zinc-700 shadow-xl">
                            <div class="w-2 h-2 bg-yellow-400 rounded-full animate-bounce"></div>
                            <div class="w-2 h-2 bg-yellow-400 rounded-full animate-bounce" style="animation-delay: 0.1s"></div>
                            <div class="w-2 h-2 bg-yellow-400 rounded-full animate-bounce" style="animation-delay: 0.2s"></div>
                        </div>
                    {:else if isMicActive}
                        <div class="absolute -top-6 left-1/2 -translate-x-1/2 flex items-center gap-2 whitespace-nowrap bg-zinc-900/80 px-3 py-1 rounded-full border border-zinc-700">
                            <span class="relative flex h-2.5 w-2.5">
                                <span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75"></span>
                                <span class="relative inline-flex rounded-full h-2.5 w-2.5 bg-green-500"></span>
                            </span>
                            <span class="text-[10px] font-bold text-zinc-300 uppercase tracking-wider">
                                {vadState === 'speaking' ? 'Listening...' : 'Processing...'}
                            </span>
                        </div>
                    {/if}
                    <button 
                        type="button"
                        onclick={toggleMic}
                        disabled={isChatting}
                        class="p-5 rounded-full transition-colors border-2 shadow-2xl {isChatting ? 'opacity-50 cursor-not-allowed bg-zinc-800 text-zinc-500 border-zinc-700' : (isMicActive ? 'bg-red-500/20 text-red-500 border-red-500/50 hover:bg-red-500/30' : 'bg-zinc-800/80 backdrop-blur-md text-zinc-300 border-zinc-700 hover:bg-zinc-700 hover:text-yellow-200')}"
                        title={isMicActive ? "Stop Microphone" : "Start Voice Interaction"}
                    >
                        <svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                            {#if isMicActive}
                                <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
                            {:else}
                                <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"></path>
                                <path d="M19 10v2a7 7 0 0 1-14 0v-2"></path>
                                <line x1="12" y1="19" x2="12" y2="22"></line>
                            {/if}
                        </svg>
                    </button>
                </div>
            {/if}
        </div>

        {#if activeTextbook}
            <div class="flex-1 bg-zinc-900 rounded-3xl overflow-hidden border border-zinc-800 shadow-2xl relative">
                {#if textbookError}
                    <div class="w-full h-full flex flex-col items-center justify-center gap-3 p-4 text-center">
                        <span class="text-3xl">📄</span>
                        <p class="text-zinc-400 text-sm">Failed to load <strong class="text-zinc-200">{activeTextbook}</strong>.</p>
                        <button 
                            class="mt-2 px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-yellow-200 text-sm font-bold rounded-lg transition-colors"
                            onclick={() => { activeTextbook = null; textbookSrc = null; textbookError = false; }}
                        >Dismiss</button>
                    </div>
                {:else if textbookSrc}
                    <embed 
                        src={textbookSrc} 
                        class="w-full h-full" 
                        type="application/pdf"
                        onerror={() => textbookError = true}
                    />
                {:else}
                    <div class="w-full h-full flex items-center justify-center">
                        <div class="w-8 h-8 border-2 border-yellow-200 border-t-transparent rounded-full animate-spin"></div>
                    </div>
                {/if}
            </div>
        {/if}
    </div>

    <div class="flex-1 min-w-0 flex flex-col pv-card rounded-2xl md:rounded-3xl overflow-hidden md:w-1/3 min-h-0 {showHandwritingPanel ? 'xl:w-[620px]' : ''} {viewMode === 'avatar' ? 'hidden' : ''} {viewMode === 'chat' ? 'md:w-full' : ''}">
        
        <div class="p-4 md:p-5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 backdrop-blur-md flex justify-between items-center shrink-0">
            <div>
                <div class="flex items-center gap-2">
                    <h2 class="font-display text-lg md:text-xl font-bold text-[var(--accent)] leading-none">Practice</h2>
                    {#if roleplayState.activeScenario}
                        <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border {roleplayState.activeScenario.badgeColor}">
                            <span>{roleplayState.activeScenario.icon}</span>
                            <span class="max-w-[120px] truncate">{roleplayState.activeScenario.title}</span>
                        </span>
                    {/if}
                </div>
                <p class="text-xs text-[var(--text-muted)] mt-1 hidden sm:block">
                    {roleplayState.activeScenario ? `Persona: ${roleplayState.activeScenario.personaName}` : 'Roleplay and get subtle corrections.'}
                </p>
            </div>
            
            <div class="flex gap-1.5 items-center relative group">
                {#if viewMode === 'chat'}
                    {@render viewModeControls()}
                {/if}
                <button 
                    type="button"
                    class="p-2 rounded-xl transition-all font-bold text-xs flex items-center gap-1.5 border {roleplayState.activeScenario ? 'bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--accent-border)]' : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:text-[var(--accent)]'}"
                    onclick={() => roleplayState.isSelectorOpen = true}
                    title="Choose Roleplay Persona & Scenario"
                >
                    <Theater class="w-4 h-4" />
                    <span class="hidden sm:inline">{roleplayState.activeScenario ? 'Scenario' : 'Roleplay'}</span>
                </button>
                <button 
                    class="p-2 rounded-xl transition-colors text-xs flex items-center gap-1 bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-muted)] hover:bg-rose-500/15 hover:text-rose-400"
                    onclick={clearChat}
                    title="Clear Chat History"
                >
                    <Trash2 class="w-4 h-4" />
                </button>
                <button 
                    class="p-2 rounded-xl transition-colors text-xs flex items-center gap-1 border {muteTts ? 'bg-rose-500/15 text-rose-400 border-rose-500/30' : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:text-[var(--accent)]'}"
                    onclick={() => muteTts = !muteTts}
                    title={muteTts ? "TTS is Muted" : "TTS is Active"}
                >
                    {#if muteTts}
                        <VolumeX class="w-4 h-4" />
                    {:else}
                        <Volume2 class="w-4 h-4" />
                    {/if}
                </button>
                {#if isIngesting}
                    <div class="w-6 h-6 rounded-full border-2 border-[var(--accent)] border-t-transparent animate-spin"></div>
                {:else}
                    <button 
                        class="p-2 rounded-xl transition-colors font-bold text-xs flex items-center gap-1 border {mapFollowMode ? 'bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--accent-border)]' : 'bg-[var(--bg-elevated)] text-[var(--text-muted)] border-[var(--border-subtle)]'}"
                        onclick={() => mapFollowMode = !mapFollowMode}
                        title={mapFollowMode ? "Curriculum Steering Active" : "Free Conversation Mode"}
                    >
                        <Compass class="w-4 h-4" />
                    </button>
                    
                    <button class="p-2 bg-zinc-800 hover:bg-zinc-700 text-yellow-200 rounded-xl transition-colors" title="Textbook Settings">
                        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/></svg>
                    </button>
                    <div class="absolute right-0 top-full mt-2 w-56 bg-zinc-800 border border-zinc-700 rounded-xl shadow-2xl overflow-hidden opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all z-10">
                        <div class="p-2 max-h-48 overflow-y-auto">
                            <button 
                                class="w-full text-left px-3 py-2 text-sm rounded-lg hover:bg-zinc-700 transition-colors {activeTextbook === null ? 'bg-zinc-700/50 text-yellow-200' : 'text-zinc-300'}"
                                onclick={() => { activeTextbook = null; resolveTextbookSrc(null); }}
                            >
                                [ None ]
                            </button>
                            {#each textbooks as book}
                                <button 
                                    class="w-full text-left px-3 py-2 text-sm rounded-lg hover:bg-zinc-700 transition-colors {activeTextbook === book ? 'bg-zinc-700/50 text-yellow-200' : 'text-zinc-300'} truncate"
                                    onclick={() => { activeTextbook = book; resolveTextbookSrc(book); }}
                                    title={book}
                                >
                                    {book}
                                </button>
                            {/each}
                        </div>
                        <div class="p-2 border-t border-zinc-700">
                            <button 
                                class="w-full text-left px-3 py-2 text-sm text-green-400 hover:bg-zinc-700 rounded-lg transition-colors flex items-center gap-2"
                                onclick={handleUpload}
                            >
                                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
                                Upload New Textbook
                            </button>
                        </div>
                    </div>
                {/if}
            </div>
        </div>

        {#if roleplayState.activeScenario}
            <div class="border-b border-zinc-800/80 bg-zinc-950/70 p-3 sm:p-4 shrink-0 transition-all">
                <div class="flex items-center justify-between gap-2">
                    <div class="flex items-center gap-2.5 min-w-0">
                        <span class="text-2xl shrink-0 p-1.5 rounded-xl bg-zinc-900 border border-zinc-800 shadow-sm">{roleplayState.activeScenario.icon}</span>
                        <div class="flex flex-col min-w-0">
                            <div class="flex items-center gap-2">
                                <h3 class="text-sm font-bold text-zinc-100 truncate">{roleplayState.activeScenario.title}</h3>
                                <span class="px-2 py-0.5 rounded-full text-[10px] font-semibold border {roleplayState.activeScenario.badgeColor}">
                                    {roleplayState.activeScenario.difficulty}
                                </span>
                            </div>
                            <span class="text-xs text-zinc-400 truncate">
                                Partner: <strong class="text-yellow-200">{roleplayState.activeScenario.personaName}</strong> <span class="text-zinc-500">({roleplayState.activeScenario.role})</span>
                            </span>
                        </div>
                    </div>

                    <div class="flex items-center gap-2 shrink-0">
                        <button
                            type="button"
                            onclick={() => roleplayState.isMissionExpanded = !roleplayState.isMissionExpanded}
                            class="text-xs px-2.5 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-700/80 flex items-center gap-1.5 transition-colors shadow-sm"
                            title="Toggle Objectives Checklist"
                        >
                            <span class="font-bold text-yellow-300">{completedCount}/{totalObjectives}</span>
                            <span class="hidden sm:inline text-zinc-400">Goals</span>
                            <span class="text-[9px] transform transition-transform {roleplayState.isMissionExpanded ? 'rotate-180' : ''}">▼</span>
                        </button>
                        <button
                            type="button"
                            onclick={() => roleplayState.isSelectorOpen = true}
                            class="p-1.5 rounded-xl bg-[var(--bg-elevated)] hover:text-[var(--accent)] text-[var(--text-muted)] border border-[var(--border-subtle)] transition-colors"
                            title="Switch Scenario"
                        >
                            <RefreshCw class="w-3.5 h-3.5" />
                        </button>
                        <button
                            type="button"
                            onclick={() => clearScenario()}
                            class="p-1.5 rounded-xl bg-[var(--bg-elevated)] hover:text-rose-400 text-[var(--text-muted)] border border-[var(--border-subtle)] transition-colors"
                            title="Exit Roleplay"
                        >
                            <X class="w-3.5 h-3.5" />
                        </button>
                    </div>
                </div>

                {#if roleplayState.isMissionExpanded}
                    <div class="mt-3 pt-3 border-t border-zinc-800/80 flex flex-col gap-2.5">
                        <p class="text-xs text-zinc-400 leading-relaxed italic bg-zinc-900/50 p-2 rounded-xl border border-zinc-800/50">
                            📍 {roleplayState.activeScenario.setting}
                        </p>
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                            {#each roleplayState.activeScenario.objectives as obj}
                                {@const isDone = !!roleplayState.completedObjectives[obj.id]}
                                <button
                                    type="button"
                                    onclick={() => toggleObjective(obj.id)}
                                    class="text-left px-2.5 py-2 rounded-xl border text-xs flex items-start gap-2 transition-all {isDone ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300 line-through opacity-85' : 'bg-zinc-900/90 border-zinc-800 text-zinc-300 hover:border-zinc-700'}"
                                >
                                    <span class="mt-0.5 text-xs shrink-0">{isDone ? '✅' : '⚪'}</span>
                                    <span class="leading-snug">{obj.description}</span>
                                </button>
                            {/each}
                        </div>
                    </div>
                {/if}
            </div>
        {/if}

        <div class="flex-1 overflow-y-auto p-4 md:p-6 space-y-6 flex flex-col min-h-0 {showHandwritingPanel ? 'max-h-[20vh] md:max-h-none' : 'min-h-[60px] md:min-h-0'}" bind:this={chatScrollContainer}>
            {#if chatHistory.length === 0}
                <div class="flex-1 flex items-center justify-center text-center">
                    <p class="text-zinc-500 text-sm">Start the conversation by saying hello in your target language!</p>
                </div>
            {:else}
                <div class="mt-auto"></div>
            {/if}

            {#each chatHistory as msg}
                {#if msg.role === 'system'}
                    <div class="flex justify-center w-full my-4">
                        <div class="px-4 py-2 bg-purple-500/10 border border-purple-500/30 text-purple-300 rounded-xl text-xs sm:text-sm max-w-[80%] text-center shadow-sm">
                            <span class="mr-2">🗜️</span>{msg.content}
                        </div>
                    </div>
                {:else}
                    <div class="flex flex-col {msg.role === 'user' ? 'items-end' : 'items-start'}">
                        <div class="px-4 py-2.5 sm:px-5 sm:py-3 rounded-2xl max-w-[85%] sm:max-w-[80%] shadow-md {msg.role === 'user' ? 'bg-[var(--accent)] text-[var(--accent-fg)] font-medium rounded-tr-sm' : 'bg-[var(--bg-elevated)] text-[var(--text-primary)] border border-[var(--border-subtle)] rounded-tl-sm'}">
                            {#if msg.role === 'assistant'}
                                <div class="text-sm sm:text-base leading-relaxed prose prose-sm max-w-none prose-p:my-1 prose-headings:my-2 text-[var(--text-primary)]">
                                    {@html marked.parse(msg.content.replace(/<start_of_turn>\s*model\s*/g, '').replace(/<start_of_turn>/g, '').replace(/<end_of_turn>/g, '').replace(/[<\[](?:anim:[a-zA-Z0-9_-]+|laugh|breath|sigh|surprise|sad|cough|cry|whisper|yell|gasp|sneeze|sniff)[>\]]/g, ''))}
                                </div>
                            {:else}
                                <p class="text-sm sm:text-base leading-relaxed">{msg.content}</p>
                                {#if msg.audioBase64}
                                    <audio src="data:audio/wav;base64,{msg.audioBase64}" controls class="mt-2 h-8 max-w-full min-w-[200px] opacity-90"></audio>
                                {/if}
                            {/if}
                        </div>
                        
                        {#if msg.role === 'user' && msg.correction}
                            <div class="mt-2 mr-2 max-w-[80%] bg-[var(--mint-soft)] px-3.5 py-2 rounded-xl border border-emerald-500/30">
                                <p class="text-[10px] sm:text-xs font-bold text-[var(--mint)] uppercase tracking-widest mb-0.5">Natural Phrasing</p>
                                <p class="text-xs sm:text-sm text-[var(--text-primary)] italic">{msg.correction}</p>
                            </div>
                        {/if}
                    </div>
                {/if}
            {/each}

            {#if isChatting}
                <div class="flex items-start">
                    <div class="px-5 py-3 bg-zinc-800 rounded-2xl rounded-tl-sm border border-zinc-700 flex items-center gap-2">
                        <div class="w-2 h-2 bg-zinc-500 rounded-full animate-bounce"></div>
                        <div class="w-2 h-2 bg-zinc-500 rounded-full animate-bounce" style="animation-delay: 0.1s"></div>
                        <div class="w-2 h-2 bg-zinc-500 rounded-full animate-bounce" style="animation-delay: 0.2s"></div>
                    </div>
                </div>
            {/if}
        </div>

        <div class="p-3 md:p-4 border-t border-zinc-800 bg-zinc-900/80 shrink-0 shadow-[0_-10px_20px_rgba(0,0,0,0.3)] z-10">
            {#if isMicActive}
                <div class="flex items-center gap-2 mb-2 px-1">
                    <span class="relative flex h-2.5 w-2.5">
                        <span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75"></span>
                        <span class="relative inline-flex rounded-full h-2.5 w-2.5 bg-green-500"></span>
                    </span>
                    <span class="text-xs font-medium text-zinc-400 uppercase tracking-wider">
                        {vadState === 'speaking' ? 'Listening...' : 'Processing...'}
                    </span>
                </div>
            {/if}

            {#if roleplayState.activeScenario && starterPhrases.length > 0}
                <div class="mb-2 pb-1 flex items-center gap-1.5 overflow-x-auto scrollbar-none">
                    <span class="text-[10px] font-bold text-yellow-300/80 uppercase tracking-wider shrink-0 flex items-center gap-1 bg-yellow-400/10 px-2 py-1 rounded-md border border-yellow-400/20">
                        <span>💡</span>
                        <span>Prompt:</span>
                    </span>
                    {#each starterPhrases as phrase}
                        <button
                            type="button"
                            onclick={() => useStarterPhrase(phrase.target)}
                            class="shrink-0 px-2.5 py-1 rounded-lg bg-zinc-800/90 hover:bg-zinc-700 hover:text-yellow-200 border border-zinc-700 text-xs text-zinc-300 transition-colors truncate max-w-[240px]"
                            title={phrase.native}
                        >
                            "{phrase.target}"
                        </button>
                    {/each}
                </div>
            {/if}

            <form class="flex gap-2" onsubmit={(e) => { e.preventDefault(); sendMessage(); }}>
                {#if isWordBuildingSupported}
                    <button 
                        type="button"
                        onclick={() => { 
                            showHandwritingPanel = !showHandwritingPanel; 
                            if (showHandwritingPanel) { 
                                if (chatInputRef) chatInputRef.blur();
                                setTimeout(() => {
                                    initDrawingCanvas();
                                    if (chatScrollContainer) chatScrollContainer.scrollTo({ top: chatScrollContainer.scrollHeight, behavior: 'smooth' });
                                }, 50); 
                            } 
                        }}
                        class="p-3 rounded-xl transition-colors border flex items-center justify-center shrink-0
                               {showHandwritingPanel ? 'bg-yellow-200 text-zinc-900 border-yellow-200' : 'bg-zinc-800 text-zinc-400 border-zinc-700 hover:bg-zinc-700 hover:text-yellow-200'}"
                        title="Handwriting Keyboard"
                    >
                        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"></path><path d="m15 5 4 4"></path></svg>
                    </button>
                {/if}
                <button 
                    type="button"
                    onclick={toggleMic}
                    class="p-3 rounded-xl transition-colors border flex items-center justify-center shrink-0
                           {isMicActive ? 'bg-red-500/20 text-red-500 border-red-500/50 hover:bg-red-500/30' : 'bg-zinc-800 text-zinc-400 border-zinc-700 hover:bg-zinc-700 hover:text-yellow-200'}"
                    title={isMicActive ? "Stop Microphone" : "Start Voice Interaction"}
                >
                    <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        {#if isMicActive}
                            <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
                        {:else}
                            <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"></path>
                            <path d="M19 10v2a7 7 0 0 1-14 0v-2"></path>
                            <line x1="12" y1="19" x2="12" y2="22"></line>
                        {/if}
                    </svg>
                </button>

                <textarea 
                    bind:this={chatInputRef}
                    bind:value={currentInput}
                    placeholder={isMicActive ? "Speak now..." : "Message..."}
                    class="pv-input flex-1 min-w-0 rounded-xl px-3 sm:px-4 py-2 sm:py-3 text-sm sm:text-base resize-none"
                    rows="1"
                    style="max-height: 120px;"
                    oninput={(e) => {
                        e.currentTarget.style.height = 'auto';
                        e.currentTarget.style.height = (e.currentTarget.scrollHeight) + 'px';
                    }}
                    onkeydown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            if (!isChatting && (currentInput.trim() || isMicActive)) {
                                sendMessage();
                                if (viewMode === 'split' && window.innerWidth < 768) {
                                    e.currentTarget.blur();
                                }
                            }
                        }
                    }}
                ></textarea>
                <button 
                    type="submit"
                    onpointerdown={(e) => {
                        if (viewMode === 'chat' || window.innerWidth >= 768) {
                            e.preventDefault();
                        }
                    }}
                    disabled={isChatting || (!currentInput.trim() && !isMicActive)}
                    class="pv-btn-primary disabled:opacity-50 px-4 sm:px-5 py-2 sm:py-3 rounded-xl shrink-0 text-sm inline-flex items-center gap-1.5"
                >
                    <Send class="w-4 h-4" />
                    <span class="hidden sm:inline">Send</span>
                </button>
            </form>
        </div>

        {#if showHandwritingPanel}
            <div class="p-3 pb-8 md:p-4 md:pb-4 border-t border-zinc-800 bg-zinc-900 flex flex-col gap-3 shrink min-h-0 max-h-[60vh] md:max-h-none shadow-inner overflow-y-auto overscroll-contain relative z-0">
                <!-- Modal Close Button -->
                <button
                    type="button"
                    onclick={() => showHandwritingPanel = false}
                    class="absolute top-2.5 right-2.5 p-1.5 rounded-lg bg-zinc-800/90 hover:bg-zinc-700 text-zinc-400 hover:text-zinc-200 transition-colors z-20"
                    title="Close Handwriting Modal"
                    aria-label="Close Handwriting Modal"
                >
                    <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                </button>
                <div class="flex flex-col xl:flex-row gap-4 items-center xl:items-stretch">
                    <!-- Canvas Column -->
                    <div class="flex flex-col items-center gap-2 w-full xl:w-auto shrink-0">
                        <canvas
                            bind:this={drawingCanvas}
                            width="280"
                            height="280"
                            class="bg-white rounded-2xl shadow-inner border-2 border-zinc-700 touch-none cursor-crosshair w-[200px] h-[200px] sm:w-[240px] sm:h-[240px]"
                            onmousedown={startDrawing}
                            onmousemove={draw}
                            onmouseup={stopDrawing}
                            onmouseleave={stopDrawing}
                            ontouchstart={startDrawing}
                            ontouchmove={draw}
                            ontouchend={stopDrawing}
                        ></canvas>
                        <div class="flex gap-2 w-[200px] sm:w-[240px]">
                            <button onclick={clearDrawingCanvas} class="flex-1 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-lg text-xs sm:text-sm font-medium transition-colors">Clear</button>
                            <button onclick={recognizeStroke} disabled={isRecognizing} class="flex-1 py-2 bg-yellow-200/20 hover:bg-yellow-200/30 text-yellow-200 border border-yellow-200/30 rounded-lg text-xs sm:text-sm font-bold transition-colors disabled:opacity-50">
                                {isRecognizing ? '...' : 'Recognize'}
                            </button>
                        </div>
                        {#if strokeStatusMsg}
                            <p class="text-[10px] sm:text-xs text-center text-zinc-400 mt-1 h-3">{strokeStatusMsg}</p>
                        {:else}
                            <div class="h-3 mt-1"></div>
                        {/if}
                    </div>

                    <!-- Builder Column -->
                    <div class="flex-1 flex flex-col gap-3 bg-zinc-950 rounded-2xl p-3 sm:p-4 border border-zinc-800 relative w-full min-w-0 shrink-0">
                        {#if activeScript === 'korean'}
                            <!-- Korean Block Builder -->
                            <div class="text-center shrink-0">
                                <h3 class="text-xs font-semibold text-zinc-400 uppercase tracking-widest">Block</h3>
                                <div class="text-4xl sm:text-5xl font-black text-yellow-200 h-14 sm:h-16 flex items-center justify-center mt-1">
                                    {composedHangul || '-'}
                                </div>
                            </div>

                            <div class="flex justify-between gap-1 sm:gap-2 shrink-0">
                                <button onclick={() => { currentSlot = 'initial'; clearDrawingCanvas(); }} class="flex-1 p-2 sm:p-3 rounded-xl border flex flex-col items-center transition-colors {currentSlot === 'initial' ? 'bg-yellow-200/10 border-yellow-200/50' : 'bg-zinc-900 border-zinc-800 hover:bg-zinc-800'}">
                                    <span class="text-[10px] sm:text-xs text-zinc-500 uppercase">Initial</span>
                                    <span class="text-lg sm:text-xl font-bold {blockInitial ? 'text-zinc-200' : 'text-zinc-600'}">{blockInitial || '-'}</span>
                                </button>
                                <button onclick={() => { currentSlot = 'vowel'; clearDrawingCanvas(); }} class="flex-1 p-2 sm:p-3 rounded-xl border flex flex-col items-center transition-colors {currentSlot === 'vowel' ? 'bg-yellow-200/10 border-yellow-200/50' : 'bg-zinc-900 border-zinc-800 hover:bg-zinc-800'}">
                                    <span class="text-[10px] sm:text-xs text-zinc-500 uppercase">Vowel</span>
                                    <span class="text-lg sm:text-xl font-bold {blockVowel ? 'text-zinc-200' : 'text-zinc-600'}">{blockVowel || '-'}</span>
                                </button>
                                <button onclick={() => { currentSlot = 'final'; clearDrawingCanvas(); }} class="flex-1 p-2 sm:p-3 rounded-xl border flex flex-col items-center transition-colors {currentSlot === 'final' ? 'bg-yellow-200/10 border-yellow-200/50' : 'bg-zinc-900 border-zinc-800 hover:bg-zinc-800'}">
                                    <span class="text-[10px] sm:text-xs text-zinc-500 uppercase">Final</span>
                                    <span class="text-lg sm:text-xl font-bold {blockFinal ? 'text-zinc-200' : 'text-zinc-600'}">{blockFinal || '-'}</span>
                                </button>
                            </div>

                            <div class="flex gap-2 mt-auto shrink-0">
                                <button onclick={clearHangulBlock} class="px-3 sm:px-4 py-2 sm:py-3 bg-zinc-800 hover:bg-red-500/20 text-zinc-300 hover:text-red-400 rounded-xl text-xs sm:text-sm font-medium transition-colors">Clear</button>
                                <button onclick={() => currentInput += " "} class="px-3 sm:px-4 py-2 sm:py-3 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-xl text-xs sm:text-sm font-medium transition-colors">Space</button>
                                <button onclick={commitHangulBlock} disabled={!composedHangul} class="flex-1 py-2 sm:py-3 bg-yellow-200 hover:bg-yellow-300 text-zinc-900 rounded-xl text-xs sm:text-sm font-bold transition-colors disabled:opacity-50 whitespace-nowrap">
                                    Enter
                                </button>
                            </div>
                        {:else}
                            <!-- Russian / Ukrainian Word Builder -->
                            <div class="text-center shrink-0">
                                <h3 class="text-xs font-semibold text-zinc-400 uppercase tracking-widest">
                                    {activeScript === 'russian' ? 'Russian Word' : 'Ukrainian Word'}
                                </h3>
                                <div class="text-2xl sm:text-3xl font-black text-yellow-200 h-12 sm:h-14 flex items-center justify-center mt-1 tracking-wider overflow-x-auto px-2">
                                    {composedWord || '—'}
                                </div>
                            </div>

                            <!-- Quick Alphabet Strip -->
                            <div class="flex flex-col gap-1 shrink-0">
                                <div class="flex items-center justify-between">
                                    <span class="text-[10px] text-zinc-500 uppercase tracking-wider font-semibold">Alphabet</span>
                                    <button
                                        type="button"
                                        onclick={() => isUppercase = !isUppercase}
                                        class="px-2 py-0.5 rounded-lg border text-[11px] font-bold transition-colors flex items-center gap-1 {isUppercase ? 'bg-yellow-200 text-zinc-900 border-yellow-200' : 'bg-zinc-800 text-zinc-400 border-zinc-700 hover:text-zinc-200'}"
                                        title="Toggle uppercase / lowercase"
                                    >
                                        {isUppercase ? 'AA' : 'aa'}
                                    </button>
                                </div>
                                <div class="flex gap-1 overflow-x-auto pb-1 max-w-full scrollbar-none">
                                    {#each (activeScript === 'russian' ? RUSSIAN_ALPHABET : UKRAINIAN_ALPHABET) as l}
                                        <button
                                            type="button"
                                            onclick={() => appendLetter(l)}
                                            class="shrink-0 w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-bold text-zinc-300 hover:text-yellow-200 transition-colors flex items-center justify-center"
                                        >
                                            {isUppercase ? l.toUpperCase() : l}
                                        </button>
                                    {/each}
                                </div>
                            </div>

                            <!-- Actions Row -->
                            <div class="flex gap-2 mt-auto shrink-0">
                                <button onclick={clearWord} disabled={!composedWord} class="px-2.5 sm:px-3 py-2 bg-zinc-800 hover:bg-red-500/20 text-zinc-300 hover:text-red-400 rounded-xl text-xs font-medium transition-colors disabled:opacity-40">Clear</button>
                                <button onclick={backspaceWord} disabled={!composedWord} class="px-2.5 sm:px-3 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-xl text-xs font-medium transition-colors disabled:opacity-40" title="Backspace">⌫</button>
                                <button onclick={() => composedWord += " "} class="px-2.5 sm:px-3 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-xl text-xs font-medium transition-colors">Space</button>
                                <button onclick={commitWord} disabled={!composedWord.trim()} class="flex-1 py-2 sm:py-3 bg-yellow-200 hover:bg-yellow-300 text-zinc-900 rounded-xl text-xs sm:text-sm font-bold transition-colors disabled:opacity-50 whitespace-nowrap">
                                    Enter
                                </button>
                            </div>
                        {/if}
                    </div>
                </div>
            </div>
        {/if}
    </div>
</div>
