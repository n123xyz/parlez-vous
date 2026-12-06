<script lang="ts">
    import { onMount, onDestroy } from 'svelte';
    import toast from 'svelte-french-toast';
    import { playSmartTTS, initTTSAudio } from '$lib/tts';
    import { settingsState } from '$lib/state/settings.svelte';
    import { progressState, awardXP, updateHighScore } from '$lib/state/progress.svelte.ts';
    import { getOfflineDashPuzzles, getLanguageMeta } from '$lib/data/languageContent';
    import { playCorrect, playWrong, playTap } from '$lib/services/sound';
    import { Flame, Trophy, Volume2, Zap, SkipForward, Sparkles, Timer } from 'lucide-svelte';

    let {
        title,
        subtitle,
        isLanguageGame = false,
        store,
        initQueue,
        popPuzzle,
        stopQueue,
    } = $props<{
        title?: string;
        subtitle?: string;
        isLanguageGame?: boolean;
        store: { isGenerating: boolean; queue: any[] };
        initQueue: () => Promise<void>;
        popPuzzle: () => Promise<any>;
        stopQueue: () => void;
    }>();

    let currentPuzzle = $state<any>(null);
    let puzzleType = $state<'keystone' | 'speedrun' | null>(null);
    let isLoading = $state(true);
    let answerInput = $state('');
    let options = $state<string[]>([]);

    // Arcade game state
    let score = $state(0);
    let combo = $state(0);
    let solvedCount = $state(0);
    let selectedOption = $state<string | null>(null);
    let feedbackState = $state<'idle' | 'correct' | 'wrong'>('idle');
    let useInstantMode = $state(false);
    let instantIndex = $state(0);
    let instantPuzzles = $derived(getOfflineDashPuzzles(settingsState.targetLanguage));

    // Speed bonus timer (15s per question)
    const BONUS_MAX = 15;
    let bonusTime = $state(BONUS_MAX);
    let bonusTimer: ReturnType<typeof setInterval> | null = null;

    let langMeta = $derived(getLanguageMeta(settingsState.targetLanguage));
    let bestScore = $derived(isLanguageGame ? progressState.highScores.dash : progressState.highScores.coding);
    let multiplier = $derived(Math.min(5, 1 + Math.floor(combo / 3)));

    function startBonusTimer() {
        stopBonusTimer();
        bonusTime = BONUS_MAX;
        bonusTimer = setInterval(() => {
            if (bonusTime > 0 && feedbackState === 'idle') {
                bonusTime = Math.max(0, +(bonusTime - 0.1).toFixed(1));
            }
        }, 100);
    }

    function stopBonusTimer() {
        if (bonusTimer) {
            clearInterval(bonusTimer);
            bonusTimer = null;
        }
    }

    function shuffleArray(array: string[]) {
        const newArr = [...array];
        for (let i = newArr.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [newArr[i], newArr[j]] = [newArr[j], newArr[i]];
        }
        return newArr;
    }

    async function handlePlayTTS() {
        if (!currentPuzzle) return;
        initTTSAudio();
        const textToPlay = currentPuzzle.code_with_blank || currentPuzzle.code;
        const cleanText = textToPlay.replace('___BLANK___', 'blank').replace('Translate into English:', '').trim();
        await playSmartTTS(cleanText, settingsState.ttsServerUrl, undefined, langMeta.code);
    }

    function loadInstantPuzzle() {
        const list = instantPuzzles;
        if (!list.length) return;
        const p = list[instantIndex % list.length];
        instantIndex++;
        currentPuzzle = p;
        puzzleType = 'speedrun';
        options = shuffleArray([p.correct_answer, ...p.distractors]);
        isLoading = false;
        feedbackState = 'idle';
        selectedOption = null;
        startBonusTimer();
    }

    function enableInstantMode() {
        playTap();
        useInstantMode = true;
        loadInstantPuzzle();
    }

    async function nextPuzzle() {
        answerInput = '';
        selectedOption = null;
        feedbackState = 'idle';

        if (useInstantMode) {
            loadInstantPuzzle();
            return;
        }

        isLoading = true;
        const rawPuzzle = await popPuzzle();
        if (rawPuzzle) {
            try {
                currentPuzzle = JSON.parse(rawPuzzle.question_data);
                puzzleType = rawPuzzle.question_type as any;
                if (puzzleType === 'speedrun') {
                    options = shuffleArray([currentPuzzle.correct_answer, ...currentPuzzle.distractors]);
                }
                startBonusTimer();
            } catch (e) {
                console.error('Invalid JSON from backend', e);
                nextPuzzle();
                return;
            }
        } else {
            currentPuzzle = null;
            puzzleType = null;
        }
        isLoading = false;
    }

    function recordSuccess() {
        combo++;
        solvedCount++;
        const speedBonus = Math.round(bonusTime * 2);
        const gained = (20 + speedBonus) * multiplier;
        score += gained;
        updateHighScore(isLanguageGame ? 'dash' : 'coding', score);
        playCorrect(combo);
        awardXP(
            12,
            isLanguageGame ? 'dash' : 'coding',
            combo >= 3 ? `${combo}x Combo (+${gained} pts)` : `+${gained} pts`,
            true
        );
    }

    function checkKeystone() {
        if (!currentPuzzle || feedbackState !== 'idle') return;
        const correct = currentPuzzle.exact_answer.trim().toLowerCase() === answerInput.trim().toLowerCase();
        if (correct) {
            feedbackState = 'correct';
            recordSuccess();
            setTimeout(() => nextPuzzle(), 650);
        } else {
            feedbackState = 'wrong';
            combo = 0;
            playWrong();
            toast.error('Not quite — try again!');
            setTimeout(() => (feedbackState = 'idle'), 500);
        }
    }

    function checkSpeedrun(selected: string) {
        if (!currentPuzzle || feedbackState !== 'idle') return;
        selectedOption = selected;
        if (selected === currentPuzzle.correct_answer) {
            feedbackState = 'correct';
            recordSuccess();
            setTimeout(() => nextPuzzle(), 650);
        } else {
            feedbackState = 'wrong';
            combo = 0;
            playWrong();
            setTimeout(() => {
                selectedOption = null;
                feedbackState = 'idle';
            }, 600);
        }
    }

    function handleKeydown(e: KeyboardEvent) {
        if (puzzleType === 'speedrun' && feedbackState === 'idle' && options.length > 0) {
            const idx = parseInt(e.key, 10) - 1;
            if (idx >= 0 && idx < options.length) {
                checkSpeedrun(options[idx]);
            }
        }
    }

    onMount(() => {
        (async () => {
            await initQueue();
            await nextPuzzle();
        })();

        const pollInterval = setInterval(() => {
            if (!useInstantMode && !currentPuzzle && !isLoading && store.queue.length > 0) {
                nextPuzzle();
            }
        }, 1000);

        return () => {
            clearInterval(pollInterval);
            stopBonusTimer();
            stopQueue();
        };
    });

    onDestroy(() => {
        stopBonusTimer();
    });
</script>

<svelte:window onkeydown={handleKeydown} />

<div class="min-h-full w-full flex flex-col p-4 md:p-8">
    <div class="max-w-3xl w-full mx-auto flex-1 flex flex-col gap-6 py-2 md:py-6">

        <!-- Header -->
        <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
                <div class="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-[var(--accent)] mb-1">
                    <Zap class="w-3.5 h-3.5 fill-current" />
                    <span>{isLanguageGame ? `${langMeta.flag} ${settingsState.targetLanguage || 'Language'} Arcade` : `${settingsState.targetProgrammingLanguage || 'Python'} Arena`}</span>
                </div>
                <h1 class="font-display text-3xl md:text-4xl font-bold text-[var(--text-primary)]">
                    {title || (isLanguageGame ? 'Speedrun Dash' : 'Polyglot Code')}
                </h1>
                {#if subtitle}
                    <p class="text-xs sm:text-sm text-[var(--text-muted)] mt-1">{subtitle}</p>
                {/if}
            </div>

            {#if isLanguageGame}
                <div class="inline-flex p-1 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] self-start">
                    <button
                        type="button"
                        onclick={() => { playTap(); useInstantMode = false; nextPuzzle(); }}
                        class="px-3 py-1.5 rounded-xl text-xs font-bold transition-colors {!useInstantMode ? 'bg-[var(--accent-soft)] text-[var(--accent)]' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'}"
                    >
                        AI Adaptive
                    </button>
                    <button
                        type="button"
                        onclick={enableInstantMode}
                        class="px-3 py-1.5 rounded-xl text-xs font-bold transition-colors {useInstantMode ? 'bg-[var(--accent-soft)] text-[var(--accent)]' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'}"
                    >
                        Instant Arcade
                    </button>
                </div>
            {/if}
        </div>

        <!-- Live Arcade HUD -->
        <div class="grid grid-cols-3 gap-3">
            <div class="pv-card rounded-2xl px-4 py-3 flex items-center justify-between">
                <span class="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">Score</span>
                <span class="text-xl font-extrabold text-[var(--accent)] tabular-nums">{score}</span>
            </div>

            <div class="pv-card rounded-2xl px-4 py-3 flex items-center justify-between">
                <span class="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1">
                    <Flame class="w-3.5 h-3.5 text-orange-400 {combo > 0 ? 'pv-flame' : ''}" />
                    Combo
                </span>
                <span class="text-xl font-extrabold text-[var(--text-primary)] tabular-nums">
                    {combo} <span class="text-xs font-bold text-orange-400">×{multiplier}</span>
                </span>
            </div>

            <div class="pv-card rounded-2xl px-4 py-3 flex items-center justify-between">
                <span class="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1">
                    <Trophy class="w-3.5 h-3.5 text-[var(--accent)]" />
                    Best
                </span>
                <span class="text-xl font-extrabold text-[var(--text-primary)] tabular-nums">{bestScore}</span>
            </div>
        </div>

        <!-- Puzzle Stage -->
        <div class="flex-1 flex flex-col justify-center">
            {#if isLoading || (!currentPuzzle && store.isGenerating)}
                <div class="pv-card rounded-3xl p-10 flex flex-col items-center justify-center text-center gap-5">
                    <div class="w-12 h-12 border-4 border-[var(--border-subtle)] border-t-[var(--accent)] rounded-full animate-spin"></div>
                    <div class="space-y-1">
                        <p class="text-base font-bold text-[var(--text-primary)]">Crafting your next challenge...</p>
                        <p class="text-xs text-[var(--text-muted)]">Waiting for local AI puzzle queue</p>
                    </div>
                    {#if isLanguageGame}
                        <button
                            type="button"
                            onclick={enableInstantMode}
                            class="pv-btn-primary px-5 py-2.5 rounded-2xl text-xs inline-flex items-center gap-2"
                        >
                            <Sparkles class="w-4 h-4" />
                            <span>Play Instant Arcade Now (No Wait)</span>
                        </button>
                    {/if}
                </div>
            {:else if currentPuzzle}
                <div class="pv-card rounded-3xl p-6 md:p-8 space-y-6 pv-pop-in">
                    <!-- Speed Bonus Timer Bar -->
                    <div class="space-y-1.5">
                        <div class="flex items-center justify-between text-xs">
                            <span class="inline-flex items-center gap-1.5 font-bold uppercase tracking-wider text-[var(--accent)]">
                                <span class="px-2.5 py-0.5 rounded-full bg-[var(--accent-soft)] border border-[var(--accent-border)]">
                                    {currentPuzzle.language}
                                </span>
                                <span class="text-[var(--text-muted)]">
                                    {puzzleType === 'keystone' ? 'Fill-in Blank' : 'Quick Choice'}
                                </span>
                            </span>
                            <span class="inline-flex items-center gap-1 font-mono-code font-bold text-[var(--text-muted)] tabular-nums">
                                <Timer class="w-3.5 h-3.5 text-[var(--accent)]" />
                                {bonusTime.toFixed(1)}s bonus
                            </span>
                        </div>
                        <div class="w-full h-1.5 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                            <div
                                class="h-full rounded-full transition-all duration-100 {bonusTime > 5 ? 'bg-gradient-to-r from-amber-400 to-emerald-400' : 'bg-rose-400'}"
                                style="width: {(bonusTime / BONUS_MAX) * 100}%"
                            ></div>
                        </div>
                    </div>

                    <!-- Prompt Display -->
                    {#if isLanguageGame}
                        <div class="rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-6 md:p-8 text-center relative">
                            <button
                                type="button"
                                onclick={handlePlayTTS}
                                class="absolute top-3.5 right-3.5 p-2.5 rounded-xl bg-[var(--bg-surface)] hover:text-[var(--accent)] text-[var(--text-secondary)] border border-[var(--border-subtle)] transition-colors"
                                aria-label="Play pronunciation"
                                title="Play audio"
                            >
                                <Volume2 class="w-4 h-4" />
                            </button>
                            <div class="font-display text-xl sm:text-2xl md:text-3xl font-bold text-[var(--text-primary)] leading-relaxed whitespace-pre-wrap px-6">
                                {puzzleType === 'keystone' ? currentPuzzle.code_with_blank : currentPuzzle.code}
                            </div>
                        </div>
                    {:else}
                        <div class="bg-[#14141f] rounded-2xl p-6 overflow-x-auto border border-[var(--border-subtle)] relative">
                            <div class="flex gap-1.5 mb-4 opacity-60">
                                <div class="w-2.5 h-2.5 rounded-full bg-rose-500"></div>
                                <div class="w-2.5 h-2.5 rounded-full bg-amber-400"></div>
                                <div class="w-2.5 h-2.5 rounded-full bg-emerald-400"></div>
                            </div>
                            <pre class="font-mono-code text-sm md:text-[15px] leading-relaxed text-zinc-200 whitespace-pre-wrap"><code class="block">{puzzleType === 'keystone' ? currentPuzzle.code_with_blank : currentPuzzle.code}</code></pre>
                        </div>
                    {/if}

                    <!-- Answer Area -->
                    {#if puzzleType === 'keystone'}
                        <div class="space-y-3">
                            <!-- svelte-ignore a11y_label_has_associated_control -->
                            <label class="block text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                                Fill in the blank
                            </label>
                            <div class="flex flex-col sm:flex-row gap-3">
                                <input
                                    type="text"
                                    bind:value={answerInput}
                                    onkeydown={(e) => e.key === 'Enter' && checkKeystone()}
                                    class="pv-input flex-1 rounded-2xl px-4 py-3.5 font-mono-code text-base {feedbackState === 'wrong' ? 'pv-shake border-rose-400' : ''}"
                                    placeholder="Type your answer..."
                                    autocomplete="off"
                                    spellcheck="false"
                                />
                                <button
                                    type="button"
                                    onclick={checkKeystone}
                                    class="pv-btn-primary px-8 py-3.5 rounded-2xl text-sm"
                                >
                                    Submit
                                </button>
                            </div>
                        </div>
                    {:else if puzzleType === 'speedrun'}
                        <div class="space-y-3">
                            <p class="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] text-center">
                                Choose answer (or press 1–4)
                            </p>
                            <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                                {#each options as opt, i}
                                    {@const isSelected = selectedOption === opt}
                                    {@const isRight = opt === currentPuzzle.correct_answer}
                                    <button
                                        type="button"
                                        onclick={() => checkSpeedrun(opt)}
                                        class="text-left rounded-2xl p-4 border transition-all flex items-center gap-3 {isSelected && feedbackState === 'correct'
                                            ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300 success-pulse'
                                            : isSelected && feedbackState === 'wrong'
                                                ? 'bg-rose-500/20 border-rose-400 text-rose-300 pv-shake'
                                                : feedbackState !== 'idle' && isRight
                                                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                                                    : 'bg-[var(--bg-elevated)] hover:bg-[var(--bg-surface-hover)] border-[var(--border-subtle)] hover:border-[var(--accent-border)] text-[var(--text-primary)]'}"
                                    >
                                        <span class="w-6 h-6 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[11px] font-mono-code font-bold text-[var(--text-muted)] flex items-center justify-center shrink-0">
                                            {i + 1}
                                        </span>
                                        <span class="text-sm font-semibold leading-snug">{opt}</span>
                                    </button>
                                {/each}
                            </div>
                        </div>
                    {/if}

                    <div class="pt-2 flex items-center justify-between text-xs text-[var(--text-muted)]">
                        <span>Solved this run: <strong class="text-[var(--text-primary)]">{solvedCount}</strong></span>
                        <button
                            type="button"
                            onclick={() => { playTap(); nextPuzzle(); }}
                            class="inline-flex items-center gap-1.5 font-semibold hover:text-[var(--accent)] transition-colors"
                        >
                            <span>Skip</span>
                            <SkipForward class="w-3.5 h-3.5" />
                        </button>
                    </div>
                </div>
            {:else}
                <div class="pv-card rounded-3xl p-10 text-center space-y-5">
                    <div class="w-14 h-14 mx-auto rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center">
                        <Sparkles class="w-7 h-7" />
                    </div>
                    <div class="space-y-1">
                        <h3 class="font-display text-2xl font-bold text-[var(--text-primary)]">No AI puzzles queued yet</h3>
                        <p class="text-sm text-[var(--text-muted)]">
                            {isLanguageGame
                                ? 'Switch to Instant Arcade to play right away, or check your AI engine in Settings.'
                                : 'Start Ollama or select an active model in Settings to generate coding puzzles.'}
                        </p>
                    </div>
                    <div class="flex flex-wrap items-center justify-center gap-3">
                        {#if isLanguageGame}
                            <button
                                type="button"
                                onclick={enableInstantMode}
                                class="pv-btn-primary px-6 py-3 rounded-2xl text-sm inline-flex items-center gap-2"
                            >
                                <Zap class="w-4 h-4 fill-current" />
                                <span>Launch Instant Arcade</span>
                            </button>
                        {/if}
                        <button
                            type="button"
                            onclick={nextPuzzle}
                            class="pv-btn-secondary px-5 py-3 rounded-2xl text-sm"
                        >
                            Retry AI Queue
                        </button>
                    </div>
                </div>
            {/if}
        </div>
    </div>
</div>
