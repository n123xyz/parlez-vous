<script lang="ts">
    import { invoke as tauriInvoke } from '@tauri-apps/api/core';
    import { onMount } from 'svelte';
    import toast from 'svelte-french-toast';
    import { settingsState } from '$lib/state/settings.svelte';
    import { awardXP } from '$lib/state/progress.svelte.ts';
    import { playCorrect, playWrong, playTap } from '$lib/services/sound';
    import { playSmartTTS } from '$lib/tts';
    import { Volume2, Eye, EyeOff, Undo2, Shuffle, ChevronLeft, ChevronRight, PenTool } from 'lucide-svelte';

    type ScriptType = 'russian' | 'ukrainian' | 'korean' | 'latin';

    interface AlphabetItem {
        char: string;
        uppercase: string;
        lowercase: string;
        name: string;
        romanization: string;
        pronunciation: string;
        script: string;
        is_vowel: boolean;
    }

    let canvas: HTMLCanvasElement;
    let ctx: CanvasRenderingContext2D;
    let isDrawing = false;
    let result = $state<string | null>(null);
    let isSubmitting = $state(false);
    let sessionCorrect = $state(0);
    let sessionTotal = $state(0);
    let masteredChars = $state<Record<string, boolean>>({});

    // Vector strokes tracking
    type Point = { x: number; y: number };
    let currentStroke: Point[] = [];
    let allStrokes = $state<Point[][]>([]);

    // Script & Alphabet state
    let activeScript = $state<ScriptType>('russian');
    let letters = $state<AlphabetItem[]>([]);
    let currentIndex = $state(0);
    let isUppercase = $state(true);
    let showGuide = $state(true);

    // Backward-compatibility state for tests
    let allJamo = $state<string[]>([]);

    // Active item & target character to draw
    let currentItem = $derived(letters[currentIndex] ?? null);
    let targetChar = $derived.by(() => {
        if (!currentItem) return '';
        if (activeScript === 'korean') return currentItem.char;
        return isUppercase ? currentItem.uppercase : currentItem.lowercase;
    });

    const SCRIPT_INFO: Record<ScriptType, { title: string; langCode: string; icon: string }> = {
        russian: { title: 'Russian', langCode: 'ru', icon: '🇷🇺' },
        ukrainian: { title: 'Ukrainian', langCode: 'uk', icon: '🇺🇦' },
        korean: { title: 'Hangul', langCode: 'ko', icon: '🇰🇷' },
        latin: { title: 'Latin', langCode: 'en', icon: '🔤' }
    };

    onMount(async () => {
        ctx = canvas.getContext('2d', { willReadFrequently: true })!;
        resetCanvas();

        try {
            allJamo = (await tauriInvoke('get_all_jamo')) as string[];
        } catch {
            allJamo = ['ㅏ', 'ㅐ', 'ㅂ', 'ㅃ', 'ㅊ', 'ㄷ', 'ㅔ', 'ㅓ', 'ㅡ', 'ㄱ'];
        }

        const target = (settingsState.targetLanguage || '').trim().toLowerCase();
        if (target.includes('korean')) {
            activeScript = 'korean';
        } else if (target.includes('ukrain')) {
            activeScript = 'ukrainian';
        } else if (target.includes('russ') || target.includes('cyrillic')) {
            activeScript = 'russian';
        } else if (target.includes('french') || target.includes('span') || target.includes('germ') || target.includes('ital')) {
            activeScript = 'latin';
        } else {
            activeScript = 'russian';
        }

        await loadAlphabet(activeScript);
    });

    async function loadAlphabet(script: ScriptType) {
        activeScript = script;
        currentIndex = 0;
        clearCanvas();

        try {
            const fetched = (await tauriInvoke('get_alphabet_letters', { script })) as AlphabetItem[];
            if (fetched && fetched.length > 0) {
                letters = fetched;
                return;
            }
        } catch {
            // Built-in fallback below
        }

        if (script === 'russian') {
            const ruChars = [
                ['А','а','a','[a]',true],['Б','б','b','[b]',false],['В','в','v','[v]',false],
                ['Г','г','g','[ɡ]',false],['Д','д','d','[d]',false],['Е','е','ye','[je]',true],
                ['Ё','ё','yo','[jo]',true],['Ж','ж','zh','[ʐ]',false],['З','з','z','[z]',false],
                ['И','и','i','[i]',true],['Й','й','y','[j]',false],['К','к','k','[k]',false],
                ['Л','л','l','[l]',false],['М','м','m','[m]',false],['Н','н','n','[n]',false],
                ['О','о','o','[o]',true],['П','п','p','[p]',false],['Р','р','r','[r]',false],
                ['С','с','s','[s]',false],['Т','т','t','[t]',false],['У','у','u','[u]',true],
                ['Ф','ф','f','[f]',false],['Х','х','kh','[x]',false],['Ц','ц','ts','[ts]',false],
                ['Ч','ч','ch','[tɕ]',false],['Ш','ш','sh','[ʂ]',false],['Щ','щ','shch','[ɕː]',false],
                ['Ъ','ъ','ʺ','[silent]',false],['Ы','ы','y','[ɨ]',true],['Ь','ь','ʹ','[palatal]',false],
                ['Э','э','e','[ɛ]',true],['Ю','ю','yu','[ju]',true],['Я','я','ya','[ja]',true]
            ];
            letters = ruChars.map(([u, l, rom, pron, v]) => ({
                char: u as string, uppercase: u as string, lowercase: l as string, name: u as string,
                romanization: rom as string, pronunciation: pron as string, script: 'cyrillic', is_vowel: v as boolean
            }));
        } else if (script === 'ukrainian') {
            const ukChars = [
                ['А','а','a','[a]',true],['Б','б','b','[b]',false],['В','в','v','[w/v]',false],
                ['Г','г','h','[ɦ]',false],['Ґ','ґ','g','[ɡ]',false],['Д','д','d','[d]',false],
                ['Е','е','e','[ɛ]',true],['Є','є','ye','[je]',true],['Ж','ж','zh','[ʒ]',false],
                ['З','з','z','[z]',false],['И','и','y','[ɪ]',true],['І','і','i','[i]',true],
                ['Ї','ї','yi','[ji]',true],['Й','й','y','[j]',false],['К','к','k','[k]',false],
                ['Л','л','l','[l]',false],['М','м','m','[m]',false],['Н','н','n','[n]',false],
                ['О','о','o','[ɔ]',true],['П','п','p','[p]',false],['Р','р','r','[r]',false],
                ['С','с','s','[s]',false],['Т','т','t','[t]',false],['У','у','u','[u]',true],
                ['Ф','ф','f','[f]',false],['Х','х','kh','[x]',false],['Ц','ц','ts','[ts]',false],
                ['Ч','ч','ch','[tʃ]',false],['Ш','ш','sh','[ʃ]',false],['Щ','щ','shch','[ʃtʃ]',false],
                ['Ь','ь','ʹ','[palatal]',false],['Ю','ю','yu','[ju]',true],['Я','я','ya','[ja]',true]
            ];
            letters = ukChars.map(([u, l, rom, pron, v]) => ({
                char: u as string, uppercase: u as string, lowercase: l as string, name: u as string,
                romanization: rom as string, pronunciation: pron as string, script: 'ukrainian', is_vowel: v as boolean
            }));
        } else if (script === 'korean') {
            const jamos = allJamo.length > 0 ? allJamo : [
                'ㅏ','ㅐ','ㅂ','ㅃ','ㅊ','ㄷ','ㅔ','ㅓ','ㅡ','ㄱ','ㄲ','ㅎ','ㅣ','ㅈ','ㅋ','ㅁ','ㄴ','ㅇ','ㅗ','ㅍ','ㄹ','ㅅ','ㅆ','ㅌ','ㅜ','ㅑ','ㅒ','ㅖ','ㅛ','ㅠ'
            ];
            const romanMap: Record<string, string> = {
                'ㅏ':'a','ㅐ':'ae','ㅂ':'b','ㅃ':'bb','ㅊ':'ch','ㄷ':'d','ㅔ':'e','ㅓ':'eo','ㅡ':'eu',
                'ㄱ':'g','ㄲ':'gg','ㅎ':'h','ㅣ':'i','ㅈ':'j','ㅋ':'k','ㅁ':'m','ㄴ':'n','ㅇ':'ng',
                'ㅗ':'o','ㅍ':'p','ㄹ':'r','ㅅ':'s','ㅆ':'ss','ㅌ':'t','ㅜ':'u','ㅑ':'ya','ㅒ':'yae',
                'ㅖ':'ye','ㅛ':'yo','ㅠ':'yu'
            };
            letters = jamos.map((j) => {
                const rom = romanMap[j] ?? '';
                const isV = ['a','ae','ya','yae','eo','e','ye','yo','u','yu','eu','i','o'].includes(rom);
                return {
                    char: j, uppercase: j, lowercase: j, name: j,
                    romanization: rom, pronunciation: `[${rom}]`, script: 'hangul', is_vowel: isV
                };
            });
        } else {
            letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((c) => ({
                char: c, uppercase: c, lowercase: c.toLowerCase(), name: c,
                romanization: c.toLowerCase(), pronunciation: `[${c.toLowerCase()}]`, script: 'latin',
                is_vowel: ['A','E','I','O','U'].includes(c)
            }));
        }
    }

    function resetCanvas() {
        if (!canvas || !ctx) return;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.lineWidth = 14;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = '#18181b';
    }

    function redrawStrokes() {
        resetCanvas();
        for (const stroke of allStrokes) {
            if (stroke.length === 0) continue;
            ctx.beginPath();
            ctx.moveTo(stroke[0].x, stroke[0].y);
            for (let i = 1; i < stroke.length; i++) {
                ctx.lineTo(stroke[i].x, stroke[i].y);
            }
            ctx.stroke();
            ctx.closePath();
        }
    }

    function undoStroke() {
        if (allStrokes.length === 0) return;
        playTap();
        allStrokes = allStrokes.slice(0, -1);
        result = null;
        redrawStrokes();
    }

    function getCoordinates(e: MouseEvent | TouchEvent) {
        const rect = canvas.getBoundingClientRect();
        const scaleX = canvas.width / rect.width;
        const scaleY = canvas.height / rect.height;
        if (e instanceof MouseEvent) {
            return { x: (e.clientX - rect.left) * scaleX, y: (e.clientY - rect.top) * scaleY };
        } else {
            return { x: (e.touches[0].clientX - rect.left) * scaleX, y: (e.touches[0].clientY - rect.top) * scaleY };
        }
    }

    function startDrawing(e: MouseEvent | TouchEvent) {
        isDrawing = true;
        const { x, y } = getCoordinates(e);
        currentStroke = [{ x, y }];
        ctx.beginPath();
        ctx.moveTo(x, y);
        e.preventDefault();
    }

    function draw(e: MouseEvent | TouchEvent) {
        if (!isDrawing) return;
        const { x, y } = getCoordinates(e);
        currentStroke.push({ x, y });
        ctx.lineTo(x, y);
        ctx.stroke();
        e.preventDefault();
    }

    function stopDrawing() {
        if (isDrawing) {
            ctx.closePath();
            isDrawing = false;
            if (currentStroke.length > 0) {
                allStrokes = [...allStrokes, [...currentStroke]];
            }
        }
    }

    function clearCanvas() {
        resetCanvas();
        result = null;
        allStrokes = [];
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
            ghostCtx.moveTo((stroke[0].x - minX) * scale + dx, (stroke[0].y - minY) * scale + dy);
            for (let i = 1; i < stroke.length; i++) {
                ghostCtx.lineTo((stroke[i].x - minX) * scale + dx, (stroke[i].y - minY) * scale + dy);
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

    async function submitCanvas() {
        const effectiveTarget = targetChar || allJamo[0] || 'ㅏ';
        if (isSubmitting || !effectiveTarget) return;
        isSubmitting = true;
        const pixels = preprocessCanvas();

        try {
            const pred = (await tauriInvoke('infer_character', {
                pixels,
                vocabId: 1,
                targetText: effectiveTarget
            })) as string;

            result = pred;
            sessionTotal++;

            const isMatch = pred.trim().toLowerCase() === effectiveTarget.trim().toLowerCase();
            if (isMatch) {
                sessionCorrect++;
                masteredChars[effectiveTarget] = true;
                playCorrect(sessionCorrect);
                awardXP(10, 'canvas', `Drew ${effectiveTarget}`, true);
                toast.success(`${effectiveTarget} ${currentItem?.romanization ? `(${currentItem.romanization})` : ''}`);
            } else {
                playWrong();
            }
        } catch (e) {
            console.error('Inference error:', e);
            toast.error(String(e));
        } finally {
            isSubmitting = false;
        }
    }

    function nextLetter() {
        if (letters.length === 0) return;
        playTap();
        currentIndex = (currentIndex + 1) % letters.length;
        clearCanvas();
    }

    function prevLetter() {
        if (letters.length === 0) return;
        playTap();
        currentIndex = (currentIndex - 1 + letters.length) % letters.length;
        clearCanvas();
    }

    function randomLetter() {
        if (letters.length <= 1) return;
        playTap();
        let next = Math.floor(Math.random() * letters.length);
        while (next === currentIndex) {
            next = Math.floor(Math.random() * letters.length);
        }
        currentIndex = next;
        clearCanvas();
    }

    function selectLetter(index: number) {
        playTap();
        currentIndex = index;
        clearCanvas();
    }

    async function playLetterAudio() {
        if (!targetChar) return;
        const langCode = SCRIPT_INFO[activeScript]?.langCode || 'en';
        await playSmartTTS(targetChar, settingsState.ttsServerUrl, undefined, langCode);
    }
</script>

<div class="max-w-lg w-full mx-auto p-4 md:p-8 flex flex-col items-center gap-5 pb-12">
    <!-- Header -->
    <div class="w-full text-center space-y-1">
        <div class="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-[var(--accent)]">
            <PenTool class="w-3.5 h-3.5" />
            <span>Handwriting Recognition Studio</span>
        </div>
        <h1 class="font-display text-3xl font-bold text-[var(--text-primary)]">Alphabet Studio</h1>
    </div>

    <!-- Script Selector Tabs -->
    <div class="w-full p-1.5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] grid grid-cols-4 gap-1">
        {#each (Object.keys(SCRIPT_INFO) as ScriptType[]) as scriptKey}
            <button
                type="button"
                class="flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl text-xs font-bold transition-all {activeScript === scriptKey
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent-border)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] border border-transparent'}"
                onclick={() => { playTap(); loadAlphabet(scriptKey); }}
            >
                <span>{SCRIPT_INFO[scriptKey].icon}</span>
                <span class="truncate">{SCRIPT_INFO[scriptKey].title}</span>
            </button>
        {/each}
    </div>

    <!-- Letter Strip -->
    {#if letters.length > 0}
        <div class="w-full overflow-x-auto scrollbar-none">
            <div class="flex gap-1.5 py-1">
                {#each letters as item, idx}
                    {@const ch = isUppercase ? item.uppercase : item.lowercase}
                    {@const isMastered = !!masteredChars[ch]}
                    <button
                        type="button"
                        class="relative min-w-[36px] h-9 rounded-xl border text-sm font-bold flex items-center justify-center transition-all {idx === currentIndex
                            ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-[var(--accent)] shadow-md'
                            : isMastered
                                ? 'bg-[var(--mint-soft)] text-[var(--mint)] border-emerald-500/30'
                                : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:border-[var(--accent-border)]'}"
                        onclick={() => selectLetter(idx)}
                    >
                        {ch}
                    </button>
                {/each}
            </div>
        </div>
    {/if}

    <!-- Target Character Showcase Card -->
    <div class="pv-card w-full rounded-3xl p-5 flex flex-col items-center gap-4">
        <div class="w-full flex items-center justify-between">
            {#if activeScript !== 'korean'}
                <div class="inline-flex p-0.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
                    <button
                        type="button"
                        class="px-2.5 py-1 rounded-lg text-xs font-bold {isUppercase ? 'bg-[var(--accent-soft)] text-[var(--accent)]' : 'text-[var(--text-muted)]'}"
                        onclick={() => { isUppercase = true; clearCanvas(); }}
                    >Aa</button>
                    <button
                        type="button"
                        class="px-2.5 py-1 rounded-lg text-xs font-bold {!isUppercase ? 'bg-[var(--accent-soft)] text-[var(--accent)]' : 'text-[var(--text-muted)]'}"
                        onclick={() => { isUppercase = false; clearCanvas(); }}
                    >aa</button>
                </div>
            {:else}
                <span class="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">Jamo</span>
            {/if}

            <div class="flex items-center gap-2">
                <button
                    type="button"
                    class="px-3 py-1.5 rounded-xl text-xs font-bold border inline-flex items-center gap-1.5 transition-colors {showGuide
                        ? 'bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--accent-border)]'
                        : 'bg-[var(--bg-elevated)] text-[var(--text-muted)] border-[var(--border-subtle)]'}"
                    onclick={() => { playTap(); showGuide = !showGuide; }}
                >
                    {#if showGuide}
                        <Eye class="w-3.5 h-3.5" />
                    {:else}
                        <EyeOff class="w-3.5 h-3.5" />
                    {/if}
                    <span>Guide</span>
                </button>

                <button
                    type="button"
                    class="p-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--accent)] hover:border-[var(--accent-border)]"
                    onclick={playLetterAudio}
                    title="Play audio"
                >
                    <Volume2 class="w-4 h-4" />
                </button>
            </div>
        </div>

        <div class="flex items-center justify-between w-full px-2">
            <button
                type="button"
                class="p-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--accent)]"
                onclick={prevLetter}
                aria-label="Previous"
            >
                <ChevronLeft class="w-5 h-5" />
            </button>

            <div class="text-center">
                <div class="font-display text-6xl font-bold text-[var(--text-primary)] leading-none">{targetChar}</div>
                <div class="flex items-center justify-center gap-2 mt-2">
                    <span class="text-base font-extrabold text-[var(--accent)]">{currentItem?.romanization || ''}</span>
                    <span class="text-xs font-mono-code text-[var(--text-muted)]">{currentItem?.pronunciation || ''}</span>
                </div>
            </div>

            <button
                type="button"
                class="p-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--accent)]"
                onclick={nextLetter}
                aria-label="Next"
            >
                <ChevronRight class="w-5 h-5" />
            </button>
        </div>
    </div>

    <!-- Drawing Pad -->
    <div
        class="relative bg-white p-1.5 rounded-3xl border-2 transition-all shadow-xl {result !== null && result.trim().toLowerCase() === targetChar.trim().toLowerCase()
            ? 'border-emerald-400 shadow-[0_0_24px_rgba(52,211,153,0.35)]'
            : result !== null
                ? 'border-rose-400 shadow-[0_0_24px_rgba(251,113,133,0.3)]'
                : 'border-[var(--border-strong)]'}"
    >
        {#if showGuide && targetChar}
            <div class="absolute inset-0 flex items-center justify-center text-[9rem] font-extrabold text-zinc-900/10 pointer-events-none select-none leading-none">
                {targetChar}
            </div>
        {/if}

        <canvas
            bind:this={canvas}
            width={280}
            height={280}
            class="block rounded-2xl cursor-crosshair touch-none w-[280px] h-[280px] relative z-10"
            onmousedown={startDrawing}
            onmousemove={draw}
            onmouseup={stopDrawing}
            onmouseout={stopDrawing}
            onblur={stopDrawing}
            ontouchstart={startDrawing}
            ontouchmove={draw}
            ontouchend={stopDrawing}
            ontouchcancel={stopDrawing}
        ></canvas>
    </div>

    <!-- Action Controls -->
    <div class="w-full flex items-center gap-2.5">
        <button
            type="button"
            class="pv-btn-secondary p-3 rounded-2xl"
            onclick={undoStroke}
            disabled={allStrokes.length === 0}
            title="Undo stroke"
        >
            <Undo2 class="w-4 h-4" />
        </button>

        <button
            type="button"
            class="pv-btn-secondary px-4 py-3 rounded-2xl text-xs font-bold"
            onclick={clearCanvas}
        >
            Clear
        </button>

        <button
            type="button"
            class="pv-btn-primary flex-1 py-3 px-4 rounded-2xl text-sm flex items-center justify-center gap-2 disabled:opacity-50"
            onclick={submitCanvas}
            disabled={isSubmitting}
        >
            {#if isSubmitting}
                <div class="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin"></div>
            {:else}
                Submit
            {/if}
        </button>

        <button
            type="button"
            class="pv-btn-secondary p-3 rounded-2xl"
            onclick={randomLetter}
            title="Random letter"
        >
            <Shuffle class="w-4 h-4" />
        </button>
    </div>

    <!-- Recognition Feedback -->
    {#if result !== null}
        {@const match = result.trim().toLowerCase() === targetChar.trim().toLowerCase()}
        <div
            class="px-4 py-2 rounded-full text-xs font-extrabold border pv-pop-in {match
                ? 'bg-[var(--mint-soft)] border-emerald-500/30 text-[var(--mint)]'
                : 'bg-[var(--coral-soft)] border-rose-500/30 text-[var(--coral)]'}"
        >
            {#if match}
                ✓ Perfect! {targetChar} ({currentItem?.romanization || ''})
            {:else}
                ✗ Recognized “{result}” · Target “{targetChar}”
            {/if}
        </div>
    {/if}

    {#if sessionTotal > 0}
        <div class="flex items-center gap-3 text-xs font-bold text-[var(--text-muted)]">
            <span>Session: {sessionCorrect}/{sessionTotal}</span>
            <div class="w-24 h-1.5 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                <div class="h-full bg-emerald-400 rounded-full transition-all" style="width: {(sessionCorrect / sessionTotal) * 100}%"></div>
            </div>
        </div>
    {/if}
</div>
