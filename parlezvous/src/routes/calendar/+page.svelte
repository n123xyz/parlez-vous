<script lang="ts">
    import { invoke } from '@tauri-apps/api/core';
    import { onMount } from 'svelte';
    import { playSmartTTS } from '$lib/tts';
    import { settingsState } from '$lib/state/settings.svelte.ts';
    import { progressState, getLocalDateKey, syncJournalDates } from '$lib/state/progress.svelte.ts';
    import { getLanguageMeta } from '$lib/data/languageContent';
    import { playTap } from '$lib/services/sound';
    import {
        Calendar as CalendarIcon,
        Flame,
        ChevronLeft,
        ChevronRight,
        Volume2,
        BookOpen,
        X,
        Sparkles,
        Trophy
    } from 'lucide-svelte';

    interface JournalEntryDTO {
        id: number;
        language_code: string;
        date: string;
        mood_input: string;
        weather_input: string;
        activity_input: string;
        generated_target_text: string;
        native_translation: string;
    }

    let entries = $state<JournalEntryDTO[]>([]);
    let isLoading = $state(true);
    let expandedEntry = $state<JournalEntryDTO | null>(null);
    let selectedDate = $state<string | null>(null);

    let now = new Date();
    let viewYear = $state(now.getFullYear());
    let viewMonth = $state(now.getMonth()); // 0-indexed

    let langMeta = $derived(getLanguageMeta(settingsState.targetLanguage));

    const monthNames = [
        'January', 'February', 'March', 'April', 'May', 'June',
        'July', 'August', 'September', 'October', 'November', 'December'
    ];
    const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

    let entriesByDate = $derived.by(() => {
        const map: Record<string, JournalEntryDTO[]> = {};
        for (const e of entries) {
            const key = (e.date || '').slice(0, 10);
            if (!map[key]) map[key] = [];
            map[key].push(e);
        }
        return map;
    });

    let calendarCells = $derived.by(() => {
        const firstDay = new Date(viewYear, viewMonth, 1).getDay();
        const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
        const cells: { day: number | null; key: string | null }[] = [];
        for (let i = 0; i < firstDay; i++) cells.push({ day: null, key: null });
        for (let d = 1; d <= daysInMonth; d++) {
            const key = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
            cells.push({ day: d, key });
        }
        return cells;
    });

    // 10-week (70-day) activity heatmap
    let heatmapDays = $derived.by(() => {
        const list: { key: string; xp: number; hasJournal: boolean }[] = [];
        const base = new Date();
        for (let i = 69; i >= 0; i--) {
            const d = new Date(base);
            d.setDate(base.getDate() - i);
            const key = getLocalDateKey(d);
            list.push({
                key,
                xp: progressState.activityByDate[key] || 0,
                hasJournal: (entriesByDate[key]?.length || 0) > 0
            });
        }
        return list;
    });

    let visibleEntries = $derived(
        selectedDate ? entriesByDate[selectedDate] || [] : entries
    );

    let todayKey = getLocalDateKey();

    function prevMonth() {
        playTap();
        if (viewMonth === 0) {
            viewMonth = 11;
            viewYear--;
        } else {
            viewMonth--;
        }
    }

    function nextMonth() {
        playTap();
        if (viewMonth === 11) {
            viewMonth = 0;
            viewYear++;
        } else {
            viewMonth++;
        }
    }

    function heatLevelClass(xp: number, hasJournal: boolean): string {
        const score = xp + (hasJournal ? 25 : 0);
        if (score >= 80) return 'bg-amber-400 border-amber-300';
        if (score >= 40) return 'bg-amber-500/75 border-amber-400/60';
        if (score > 0) return 'bg-amber-500/35 border-amber-500/40';
        return 'bg-[var(--bg-elevated)] border-[var(--border-subtle)]';
    }

    onMount(async () => {
        try {
            const loaded = (await invoke('get_journal_entries')) as JournalEntryDTO[];
            entries = loaded || [];
            syncJournalDates(entries.map((e) => e.date));
        } catch (e) {
            console.error('Failed to load journal entries:', e);
        } finally {
            isLoading = false;
        }
    });
</script>

<div class="max-w-6xl w-full mx-auto p-4 md:p-8 flex flex-col gap-6 pb-12">
    <!-- Header -->
    <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[var(--border-subtle)] pb-5">
        <div>
            <div class="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-[var(--accent)] mb-1">
                <CalendarIcon class="w-3.5 h-3.5" />
                <span>Habits & Journal Archive</span>
            </div>
            <h1 class="font-display text-3xl md:text-4xl font-bold text-[var(--text-primary)]">Study Calendar</h1>
            <p class="text-xs sm:text-sm text-[var(--text-muted)] mt-1">
                Visualize your daily consistency and revisit past journal stories.
            </p>
        </div>

        <div class="flex items-center gap-3">
            <div class="pv-card px-4 py-2.5 rounded-2xl flex items-center gap-2">
                <Flame class="w-4 h-4 text-orange-400 {progressState.streak > 0 ? 'pv-flame' : ''}" />
                <div>
                    <div class="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">Streak</div>
                    <div class="text-sm font-extrabold text-[var(--text-primary)]">{progressState.streak} days</div>
                </div>
            </div>
            <div class="pv-card px-4 py-2.5 rounded-2xl flex items-center gap-2">
                <Trophy class="w-4 h-4 text-[var(--accent)]" />
                <div>
                    <div class="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">Best</div>
                    <div class="text-sm font-extrabold text-[var(--text-primary)]">{progressState.bestStreak} days</div>
                </div>
            </div>
        </div>
    </div>

    <!-- Top Section: Monthly Calendar + Heatmap -->
    <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <!-- Interactive Monthly Calendar -->
        <div class="lg:col-span-7 pv-card rounded-3xl p-6 space-y-5">
            <div class="flex items-center justify-between">
                <h2 class="font-display text-xl font-bold text-[var(--text-primary)]">
                    {monthNames[viewMonth]} {viewYear}
                </h2>
                <div class="flex items-center gap-1.5">
                    {#if selectedDate}
                        <button
                            type="button"
                            onclick={() => { playTap(); selectedDate = null; }}
                            class="px-2.5 py-1 rounded-xl text-xs font-bold bg-[var(--accent-soft)] text-[var(--accent)] mr-1"
                        >
                            Clear filter
                        </button>
                    {/if}
                    <button
                        type="button"
                        onclick={prevMonth}
                        class="p-2 rounded-xl bg-[var(--bg-elevated)] hover:border-[var(--accent-border)] border border-[var(--border-subtle)] text-[var(--text-secondary)]"
                        aria-label="Previous month"
                    >
                        <ChevronLeft class="w-4 h-4" />
                    </button>
                    <button
                        type="button"
                        onclick={nextMonth}
                        class="p-2 rounded-xl bg-[var(--bg-elevated)] hover:border-[var(--accent-border)] border border-[var(--border-subtle)] text-[var(--text-secondary)]"
                        aria-label="Next month"
                    >
                        <ChevronRight class="w-4 h-4" />
                    </button>
                </div>
            </div>

            <div class="grid grid-cols-7 gap-1.5 text-center">
                {#each weekdays as wd}
                    <div class="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] py-1">
                        {wd}
                    </div>
                {/each}

                {#each calendarCells as cell}
                    {#if cell.day === null}
                        <div class="aspect-square"></div>
                    {:else}
                        {@const dayEntries = entriesByDate[cell.key!] || []}
                        {@const dayXp = progressState.activityByDate[cell.key!] || 0}
                        {@const hasActivity = dayXp > 0 || dayEntries.length > 0}
                        {@const isToday = cell.key === todayKey}
                        {@const isSelected = cell.key === selectedDate}
                        <button
                            type="button"
                            onclick={() => {
                                playTap();
                                selectedDate = selectedDate === cell.key ? null : cell.key;
                            }}
                            class="aspect-square rounded-xl border flex flex-col items-center justify-center relative transition-all text-xs font-bold {isSelected
                                ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-[var(--accent)] shadow-md'
                                : hasActivity
                                    ? 'bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--accent-border)] hover:brightness-110'
                                    : isToday
                                        ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] border-[var(--accent)]'
                                        : 'bg-[var(--bg-elevated)]/40 text-[var(--text-secondary)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]'}"
                        >
                            <span>{cell.day}</span>
                            {#if dayEntries.length > 0}
                                <span class="w-1.5 h-1.5 rounded-full mt-0.5 {isSelected ? 'bg-[var(--accent-fg)]' : 'bg-[var(--mint)]'}"></span>
                            {/if}
                        </button>
                    {/if}
                {/each}
            </div>
        </div>

        <!-- 10-Week Activity Heatmap -->
        <div class="lg:col-span-5 pv-card rounded-3xl p-6 flex flex-col justify-between gap-5">
            <div>
                <h2 class="font-display text-xl font-bold text-[var(--text-primary)]">10-Week Momentum</h2>
                <p class="text-xs text-[var(--text-muted)] mt-0.5">Every square tracks your daily XP & journal entries.</p>
            </div>

            <div class="grid grid-cols-10 gap-2">
                {#each heatmapDays as day}
                    <div
                        class="aspect-square rounded-md border transition-transform hover:scale-110 {heatLevelClass(day.xp, day.hasJournal)}"
                        title="{day.key}: {day.xp} XP{day.hasJournal ? ' · Journal Entry' : ''}"
                    ></div>
                {/each}
            </div>

            <div class="flex items-center justify-between text-[11px] text-[var(--text-muted)] pt-3 border-t border-[var(--border-subtle)]">
                <span>Less</span>
                <div class="flex items-center gap-1.5">
                    <span class="w-3.5 h-3.5 rounded bg-[var(--bg-elevated)] border border-[var(--border-subtle)]"></span>
                    <span class="w-3.5 h-3.5 rounded bg-amber-500/35 border border-amber-500/40"></span>
                    <span class="w-3.5 h-3.5 rounded bg-amber-500/75 border border-amber-400/60"></span>
                    <span class="w-3.5 h-3.5 rounded bg-amber-400 border border-amber-300"></span>
                </div>
                <span>More</span>
            </div>
        </div>
    </div>

    <!-- Entries Section -->
    <div class="space-y-4">
        <div class="flex items-center justify-between">
            <h2 class="font-display text-2xl font-bold text-[var(--text-primary)]">
                {selectedDate ? `Entries for ${selectedDate}` : `Journal Archive (${entries.length})`}
            </h2>
            <a href="/journal" class="pv-btn-primary px-4 py-2 rounded-xl text-xs inline-flex items-center gap-1.5">
                <Sparkles class="w-3.5 h-3.5" />
                <span>Write Today</span>
            </a>
        </div>

        {#if isLoading}
            <div class="py-16 flex items-center justify-center">
                <div class="w-10 h-10 border-4 border-[var(--accent)] border-t-transparent rounded-full animate-spin"></div>
            </div>
        {:else if visibleEntries.length === 0}
            <div class="pv-card rounded-3xl p-10 text-center space-y-3">
                <div class="w-12 h-12 mx-auto rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center">
                    <BookOpen class="w-6 h-6" />
                </div>
                <p class="text-sm font-semibold text-[var(--text-secondary)]">
                    {selectedDate ? `No journal entries recorded on ${selectedDate}.` : 'No journal entries yet — write your first one to start your archive!'}
                </p>
            </div>
        {:else}
            <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {#each visibleEntries as entry}
                    <button
                        type="button"
                        class="pv-card-interactive rounded-2xl p-5 flex flex-col gap-3 text-left"
                        onclick={() => { playTap(); expandedEntry = entry; }}
                    >
                        <div class="flex justify-between items-start border-b border-[var(--border-subtle)] pb-3 w-full">
                            <div>
                                <span class="text-[10px] font-bold tracking-widest text-[var(--text-muted)] uppercase">
                                    {entry.language_code}
                                </span>
                                <div class="text-base font-bold text-[var(--accent)]">{entry.date}</div>
                            </div>
                            <div class="flex flex-wrap justify-end gap-1">
                                {#if entry.mood_input}
                                    <span class="px-2 py-0.5 rounded-lg bg-[var(--bg-elevated)] text-[11px] font-semibold text-[var(--text-secondary)]">
                                        {entry.mood_input}
                                    </span>
                                {/if}
                                {#if entry.weather_input}
                                    <span class="px-2 py-0.5 rounded-lg bg-[var(--bg-elevated)] text-[11px] font-semibold text-[var(--text-secondary)]">
                                        {entry.weather_input}
                                    </span>
                                {/if}
                            </div>
                        </div>

                        <p class="text-sm text-[var(--text-primary)] leading-relaxed line-clamp-4">
                            {entry.generated_target_text}
                        </p>
                        <p class="text-xs text-[var(--text-muted)] italic line-clamp-2 mt-auto">
                            {entry.native_translation}
                        </p>
                    </button>
                {/each}
            </div>
        {/if}
    </div>

    <!-- Reader Modal -->
    {#if expandedEntry}
        <!-- svelte-ignore a11y_click_events_have_key_events -->
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div
            class="fixed inset-0 bg-black/75 flex items-center justify-center p-4 z-50 backdrop-blur-sm"
            onclick={() => (expandedEntry = null)}
        >
            <div
                class="pv-card rounded-3xl p-6 sm:p-8 max-w-2xl w-full relative max-h-[85vh] overflow-y-auto space-y-6 pv-pop-in"
                onclick={(e) => e.stopPropagation()}
            >
                <div class="flex items-start justify-between border-b border-[var(--border-subtle)] pb-4">
                    <div>
                        <span class="text-xs font-bold uppercase tracking-widest text-[var(--text-muted)]">
                            {expandedEntry.language_code}
                        </span>
                        <h3 class="font-display text-2xl font-bold text-[var(--accent)]">{expandedEntry.date}</h3>
                    </div>

                    <div class="flex items-center gap-2">
                        <button
                            type="button"
                            class="pv-btn-primary p-2 rounded-xl"
                            onclick={() => playSmartTTS(expandedEntry!.generated_target_text, settingsState.ttsServerUrl, undefined, langMeta.code)}
                            title="Play Audio"
                        >
                            <Volume2 class="w-4 h-4" />
                        </button>
                        <button
                            type="button"
                            class="p-2 rounded-xl bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                            onclick={() => (expandedEntry = null)}
                        >
                            <X class="w-4 h-4" />
                        </button>
                    </div>
                </div>

                <div class="space-y-6">
                    <div>
                        <h4 class="text-xs font-bold uppercase tracking-widest text-[var(--text-muted)] mb-2">Entry</h4>
                        <p class="font-display text-xl text-[var(--text-primary)] leading-relaxed whitespace-pre-wrap">
                            {expandedEntry.generated_target_text}
                        </p>
                    </div>

                    <div class="pt-4 border-t border-[var(--border-subtle)]">
                        <h4 class="text-xs font-bold uppercase tracking-widest text-[var(--text-muted)] mb-2">Translation</h4>
                        <p class="text-sm sm:text-base text-[var(--text-secondary)] italic whitespace-pre-wrap leading-relaxed">
                            {expandedEntry.native_translation}
                        </p>
                    </div>
                </div>
            </div>
        </div>
    {/if}
</div>
