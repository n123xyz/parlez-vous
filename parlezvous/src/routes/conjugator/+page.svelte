<script lang="ts">
    import { invoke } from '@tauri-apps/api/core';
    import { settingsState } from '$lib/state/settings.svelte.ts';
    import { awardXP, updateHighScore } from '$lib/state/progress.svelte.ts';
    import { getLanguageMeta, getOfflineConjugationDrills } from '$lib/data/languageContent';
    import { playCorrect, playWrong, playTap } from '$lib/services/sound';
    import toast from 'svelte-french-toast';
    import { onMount, onDestroy, tick } from 'svelte';
    import { timeTracker } from '$lib/state/timeTracker.svelte.ts';
    import { Brain, Flame, ArrowRight, Sparkles, CheckCircle2, XCircle, Timer } from 'lucide-svelte';

    interface ConjugationExercise {
        subject: string;
        tense: string;
        sentence: string;
        verb: string;
        answer: string;
        translation: string;
    }

    interface ConjugationResponse {
        exercise: ConjugationExercise;
        history_id: number;
    }

    interface HistoryEntry {
        exercise: ConjugationExercise;
        userAnswer: string;
        correct: boolean;
    }

    let isGenerating = $state(false);
    let exercise = $state<ConjugationExercise | null>(null);
    let historyId = $state<number | null>(null);
    let userAnswer = $state('');
    let hasSubmitted = $state(false);
    let isCorrect = $state(false);
    let streak = $state(0);

    // Offline Instant Dojo support
    let useInstantDojo = $state(false);
    let offlineIndex = $state(0);
    let langMeta = $derived(getLanguageMeta(settingsState.targetLanguage));
    let offlineDrills = $derived(getOfflineConjugationDrills(settingsState.targetLanguage));

    let displaySentence = $derived.by(() => {
        if (!exercise) return '';
        const escapeRegExp = (str: string) => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const exactRegex = new RegExp(escapeRegExp(exercise.answer), 'i');
        if (exactRegex.test(exercise.sentence)) {
            return exercise.sentence.replace(exactRegex, '______');
        }
        const verbRegex = new RegExp(escapeRegExp(exercise.verb), 'i');
        return exercise.sentence.replace(verbRegex, '______');
    });

    let history = $state<HistoryEntry[]>([]);
    let recentScore = $derived(() => {
        const last10 = history.slice(-10);
        return last10.filter((h) => h.correct).length;
    });

    // Timer
    let timerSeconds = $state(0);
    let timerMax = $state(120);
    let timerInterval: ReturnType<typeof setInterval> | null = null;
    let timerActive = $state(false);

    let inputEl: HTMLInputElement | undefined = $state(undefined);
    let pageEl: HTMLDivElement | undefined = $state(undefined);

    function computeTimerDuration(score: number): number {
        const MAX_TIME = 180;
        const MIN_TIME = 30;
        const clamped = Math.max(0, Math.min(10, score));
        return Math.round(MAX_TIME - ((MAX_TIME - MIN_TIME) * clamped) / 10);
    }

    function startTimer() {
        stopTimer();
        timerMax = computeTimerDuration(recentScore());
        timerSeconds = timerMax;
        timerActive = true;
        timerInterval = setInterval(() => {
            timerSeconds--;
            if (timerSeconds <= 0) {
                if (!hasSubmitted && exercise) {
                    checkAnswer();
                }
                generateExercise();
            }
        }, 1000);
    }

    function stopTimer() {
        if (timerInterval) {
            clearInterval(timerInterval);
            timerInterval = null;
        }
        timerActive = false;
    }

    async function loadInstantExercise() {
        stopTimer();
        const drills = offlineDrills;
        if (!drills.length) return;
        const item = drills[offlineIndex % drills.length];
        offlineIndex++;
        exercise = { ...item };
        historyId = null;
        userAnswer = '';
        hasSubmitted = false;
        isGenerating = false;
        await tick();
        inputEl?.focus();
        startTimer();
    }

    async function generateExercise() {
        playTap();
        if (useInstantDojo) {
            await loadInstantExercise();
            return;
        }

        if (!settingsState.activeModel) {
            useInstantDojo = true;
            await loadInstantExercise();
            return;
        }

        stopTimer();
        isGenerating = true;
        exercise = null;
        historyId = null;
        userAnswer = '';
        hasSubmitted = false;

        try {
            const result = (await invoke('generate_conjugation_exercise', {
                language: settingsState.targetLanguage,
                model: settingsState.activeModel
            })) as ConjugationResponse;
            exercise = result.exercise;
            historyId = result.history_id;
        } catch (e) {
            console.error('Failed to generate exercise:', e);
            toast.error('AI offline — switching to Instant Practice!');
            useInstantDojo = true;
            await loadInstantExercise();
            return;
        } finally {
            isGenerating = false;
        }

        if (exercise) {
            await tick();
            inputEl?.focus();
            startTimer();
        }
    }

    function checkAnswer() {
        if (!exercise || hasSubmitted) return;
        stopTimer();
        hasSubmitted = true;
        isCorrect = userAnswer.trim().toLowerCase() === exercise.answer.trim().toLowerCase();

        if (isCorrect) {
            streak++;
            updateHighScore('conjugator', streak);
            playCorrect(streak);
            awardXP(15, 'conjugator', streak >= 3 ? `${streak}x Verb Streak!` : 'Correct Conjugation', true);
        } else {
            streak = 0;
            playWrong();
        }

        history = [...history, { exercise, userAnswer: userAnswer.trim(), correct: isCorrect }].slice(-10);

        if (historyId !== null) {
            invoke('record_conjugation_result', { historyId, correct: isCorrect }).catch(() => {});
        }

        tick().then(() => pageEl?.focus());
    }

    function insertAccent(ch: string) {
        if (hasSubmitted) return;
        playTap();
        userAnswer += ch;
        inputEl?.focus();
    }

    function handleKeydown(e: KeyboardEvent) {
        if (e.key === 'Enter' && !hasSubmitted && userAnswer.trim()) {
            e.preventDefault();
            checkAnswer();
        }
    }

    function handlePageKeydown(e: KeyboardEvent) {
        if (e.key === 'Enter' && hasSubmitted && document.activeElement !== inputEl) {
            e.preventDefault();
            generateExercise();
        }
    }

    let timerProgress = $derived(timerMax > 0 ? timerSeconds / timerMax : 0);
    let timerColor = $derived(() => {
        if (timerProgress > 0.5) return 'var(--accent)';
        if (timerProgress > 0.2) return '#fb923c';
        return '#fb7185';
    });

    function fmtTime(s: number): string {
        const m = Math.floor(s / 60);
        const sec = s % 60;
        return `${m}:${sec.toString().padStart(2, '0')}`;
    }

    onMount(() => {
        timeTracker.startTracking();
    });

    onDestroy(() => {
        stopTimer();
        invoke('cancel_conjugation_generation').catch(() => {});
        timeTracker.flushTime();
        timeTracker.stopTracking();
    });
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div
    class="w-full max-w-5xl mx-auto p-4 md:p-8 flex flex-col gap-6 pb-12 outline-none"
    role="application"
    tabindex="0"
    onkeydown={handlePageKeydown}
    bind:this={pageEl}
>
    <!-- Header -->
    <div class="flex flex-col md:flex-row justify-between items-start md:items-end gap-4 border-b border-[var(--border-subtle)] pb-5">
        <div>
            <div class="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-[var(--accent)] mb-1">
                <span>{langMeta.flag}</span>
                <span>{settingsState.targetLanguage || 'French'} Grammar Dojo</span>
            </div>
            <h1 class="font-display text-3xl md:text-4xl font-bold text-[var(--text-primary)]">Verb Conjugator</h1>
        </div>

        <div class="flex flex-wrap items-center gap-3">
            <div class="inline-flex p-1 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
                <button
                    type="button"
                    onclick={() => { playTap(); useInstantDojo = false; }}
                    class="px-3 py-1.5 rounded-xl text-xs font-bold transition-colors {!useInstantDojo ? 'bg-[var(--accent-soft)] text-[var(--accent)]' : 'text-[var(--text-muted)]'}"
                >
                    AI Adaptive
                </button>
                <button
                    type="button"
                    onclick={() => { playTap(); useInstantDojo = true; loadInstantExercise(); }}
                    class="px-3 py-1.5 rounded-xl text-xs font-bold transition-colors {useInstantDojo ? 'bg-[var(--accent-soft)] text-[var(--accent)]' : 'text-[var(--text-muted)]'}"
                >
                    Instant Drills
                </button>
            </div>

            {#if streak > 0}
                <div class="pv-card px-3.5 py-2 rounded-2xl flex items-center gap-1.5 text-sm font-extrabold text-orange-400">
                    <Flame class="w-4 h-4 pv-flame" />
                    <span>{streak}x</span>
                </div>
            {/if}

            {#if history.length > 0}
                <div class="pv-card px-4 py-2 rounded-2xl flex items-center gap-2">
                    <span class="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">Last 10</span>
                    <span class="text-lg font-extrabold tabular-nums text-[var(--accent)]">{recentScore()}/10</span>
                </div>
            {/if}

            <button
                id="new-exercise-btn"
                type="button"
                class="pv-btn-primary py-2.5 px-5 rounded-2xl text-sm inline-flex items-center gap-2 disabled:opacity-50"
                onclick={generateExercise}
                disabled={isGenerating}
            >
                <Sparkles class="w-4 h-4" />
                <span>{isGenerating ? 'Crafting...' : 'New Exercise'}</span>
            </button>
        </div>
    </div>

    <!-- Main Layout -->
    <div class="flex flex-col lg:flex-row gap-6 flex-1">
        <div class="flex-1 flex flex-col">
            {#if isGenerating}
                <div class="pv-card rounded-3xl p-12 flex flex-col items-center justify-center min-h-[380px] gap-4">
                    <div class="w-12 h-12 border-4 border-[var(--border-subtle)] border-t-[var(--accent)] rounded-full animate-spin"></div>
                    <p class="text-sm font-semibold text-[var(--text-secondary)]">Generating tailored verb drill...</p>
                </div>
            {:else if exercise}
                <div class="pv-card rounded-3xl p-6 sm:p-8 md:p-10 space-y-6 pv-pop-in">
                    <!-- Timer Bar -->
                    {#if timerActive}
                        <div class="flex items-center gap-3">
                            <Timer class="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                            <div class="flex-1 h-2 bg-[var(--bg-subtle)] rounded-full overflow-hidden">
                                <div
                                    class="h-full rounded-full transition-all duration-1000 ease-linear"
                                    style="width: {timerProgress * 100}%; background: {timerColor()}"
                                ></div>
                            </div>
                            <span class="text-xs font-mono-code font-bold tabular-nums min-w-[42px] text-right" style="color: {timerColor()}">
                                {fmtTime(timerSeconds)}
                            </span>
                        </div>
                    {/if}

                    <div class="flex flex-col gap-6 items-center text-center">
                        <div class="space-y-1">
                            <h2 class="font-display text-4xl md:text-5xl font-bold text-[var(--text-primary)]">{exercise.verb}</h2>
                            <p class="text-sm font-semibold text-[var(--accent)] italic">({exercise.translation})</p>
                        </div>

                        <div class="flex flex-wrap justify-center gap-3 w-full">
                            <div class="bg-[var(--bg-elevated)] border border-[var(--border-subtle)] px-5 py-2.5 rounded-2xl flex flex-col items-center min-w-[120px]">
                                <span class="text-[10px] font-bold uppercase tracking-widest text-[var(--text-muted)]">Tense</span>
                                <span class="text-sm font-extrabold text-[var(--accent)]">{exercise.tense}</span>
                            </div>
                            <div class="bg-[var(--bg-elevated)] border border-[var(--border-subtle)] px-5 py-2.5 rounded-2xl flex flex-col items-center min-w-[120px]">
                                <span class="text-[10px] font-bold uppercase tracking-widest text-[var(--text-muted)]">Subject</span>
                                <span class="text-sm font-extrabold text-[var(--text-primary)]">{exercise.subject}</span>
                            </div>
                        </div>

                        <div class="w-full p-5 rounded-2xl bg-[var(--bg-elevated)]/70 border border-[var(--border-subtle)] text-lg md:text-2xl font-medium text-[var(--text-primary)] leading-relaxed">
                            {displaySentence}
                        </div>

                        <div class="w-full max-w-md space-y-3">
                            <input
                                id="conjugation-input"
                                type="text"
                                autocomplete="new-password"
                                autocorrect="off"
                                autocapitalize="off"
                                spellcheck="false"
                                bind:value={userAnswer}
                                bind:this={inputEl}
                                onkeydown={handleKeydown}
                                placeholder="Type conjugated verb..."
                                disabled={hasSubmitted}
                                class="pv-input w-full rounded-2xl px-5 py-4 text-lg font-bold text-center"
                            />

                            <!-- Special Accent Helper Keys -->
                            {#if langMeta.accentKeys.length > 0 && !hasSubmitted}
                                <div class="flex flex-wrap justify-center gap-1.5">
                                    {#each langMeta.accentKeys as ch}
                                        <button
                                            type="button"
                                            onclick={() => insertAccent(ch)}
                                            class="px-2.5 py-1 rounded-lg bg-[var(--bg-elevated)] hover:border-[var(--accent-border)] border border-[var(--border-subtle)] text-xs font-bold text-[var(--text-primary)]"
                                        >
                                            {ch}
                                        </button>
                                    {/each}
                                </div>
                            {/if}

                            {#if !hasSubmitted}
                                <button
                                    id="submit-answer-btn"
                                    type="button"
                                    class="pv-btn-primary w-full py-3.5 px-6 rounded-2xl text-sm disabled:opacity-50"
                                    onclick={checkAnswer}
                                    disabled={!userAnswer.trim()}
                                >
                                    Check Answer
                                </button>
                            {:else}
                                {#if isCorrect}
                                    <div class="w-full bg-[var(--mint-soft)] border border-emerald-500/30 text-[var(--mint)] font-bold py-4 px-6 rounded-2xl flex items-center justify-center gap-2 success-pulse">
                                        <CheckCircle2 class="w-5 h-5" />
                                        <span>Spot on! +15 XP</span>
                                    </div>
                                {:else}
                                    <div class="w-full bg-[var(--coral-soft)] border border-rose-500/30 text-[var(--coral)] font-bold py-4 px-6 rounded-2xl space-y-1 pv-shake">
                                        <div class="flex items-center justify-center gap-2">
                                            <XCircle class="w-5 h-5" />
                                            <span>Not quite</span>
                                        </div>
                                        <div class="text-xs text-[var(--text-muted)] uppercase tracking-wider pt-1">Correct answer</div>
                                        <div class="font-display text-2xl text-[var(--text-primary)]">{exercise.answer}</div>
                                    </div>
                                {/if}

                                <button
                                    type="button"
                                    onclick={generateExercise}
                                    class="pv-btn-primary w-full py-3.5 px-6 rounded-2xl text-sm inline-flex items-center justify-center gap-2"
                                >
                                    <span>Next Verb (Enter)</span>
                                    <ArrowRight class="w-4 h-4" />
                                </button>
                            {/if}
                        </div>
                    </div>
                </div>
            {:else}
                <div class="pv-card rounded-3xl p-10 flex flex-col items-center justify-center text-center min-h-[380px] gap-5">
                    <div class="w-16 h-16 rounded-2xl bg-[var(--sky-soft)] text-[var(--sky)] flex items-center justify-center">
                        <Brain class="w-8 h-8" />
                    </div>
                    <div class="space-y-1.5 max-w-md">
                        <h3 class="font-display text-2xl font-bold text-[var(--text-primary)]">Ready to train tenses?</h3>
                        <p class="text-sm text-[var(--text-secondary)]">
                            Start an adaptive AI verb session or jump straight into instant curated drills for {settingsState.targetLanguage || 'French'}.
                        </p>
                    </div>
                    <div class="flex flex-wrap items-center justify-center gap-3">
                        <button
                            type="button"
                            onclick={generateExercise}
                            class="pv-btn-primary px-6 py-3 rounded-2xl text-sm inline-flex items-center gap-2"
                        >
                            <Sparkles class="w-4 h-4" />
                            <span>Start AI Drill</span>
                        </button>
                        <button
                            type="button"
                            onclick={() => { useInstantDojo = true; loadInstantExercise(); }}
                            class="pv-btn-secondary px-5 py-3 rounded-2xl text-sm"
                        >
                            Play Instant Drills
                        </button>
                    </div>
                </div>
            {/if}
        </div>

        <!-- Recent History Sidebar -->
        {#if history.length > 0}
            <div class="lg:w-72 shrink-0">
                <div class="pv-card rounded-3xl p-5 space-y-3">
                    <h3 class="text-xs font-bold tracking-widest text-[var(--text-muted)] uppercase">Session Log</h3>
                    <div class="space-y-2">
                        {#each [...history].reverse() as entry, i (history.length - 1 - i)}
                            <div class="flex items-center gap-3 px-3 py-2.5 rounded-xl border {entry.correct ? 'bg-[var(--mint-soft)] border-emerald-500/20' : 'bg-[var(--coral-soft)] border-rose-500/20'}">
                                <span class="text-sm font-bold shrink-0 {entry.correct ? 'text-[var(--mint)]' : 'text-[var(--coral)]'}">
                                    {entry.correct ? '✓' : '✗'}
                                </span>
                                <div class="min-w-0 flex-1">
                                    <div class="text-xs font-bold text-[var(--text-primary)] truncate">{entry.exercise.verb}</div>
                                    <div class="text-[11px] text-[var(--text-muted)] truncate">{entry.exercise.subject} · {entry.exercise.tense}</div>
                                </div>
                                <span class="text-xs font-mono-code font-semibold text-[var(--text-secondary)] shrink-0">
                                    {entry.correct ? entry.userAnswer : entry.exercise.answer}
                                </span>
                            </div>
                        {/each}
                    </div>
                </div>
            </div>
        {/if}
    </div>
</div>
