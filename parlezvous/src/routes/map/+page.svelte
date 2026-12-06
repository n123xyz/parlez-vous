<script lang="ts">
    import { invoke } from '@tauri-apps/api/core';
    import { onMount } from 'svelte';
    import { settingsState } from '$lib/state/settings.svelte.ts';
    import { CURRICULUM_TIERS, getTierFromXP, XP_THRESHOLDS } from '$lib/curriculum';
    import { getLanguageMeta } from '$lib/data/languageContent';
    import { playTap } from '$lib/services/sound';
    import toast from 'svelte-french-toast';
    import { Map as MapIcon, Lock, Compass, BookOpen, Brain, Bot, ChevronDown, Sparkles } from 'lucide-svelte';

    let userTier = $state(1);
    let totalXp = $state(0);
    let activeThemeId = $state('greetings');
    let expandedThemeId = $state<string | null>(null);
    let isLoading = $state(true);

    let langMeta = $derived(getLanguageMeta(settingsState.targetLanguage));

    onMount(async () => {
        if (!settingsState.isLoaded) {
            await new Promise((r) => setTimeout(r, 120));
        }

        try {
            const curr: any = await invoke('get_curriculum', { language: settingsState.targetLanguage });
            userTier = getTierFromXP(curr.total_xp);
            totalXp = curr.total_xp;
            activeThemeId = curr.active_theme_id;
        } catch (e) {
            console.error('Failed to load curriculum', e);
        } finally {
            isLoading = false;
        }
    });

    function isLocked(tier: number) {
        const skill = (settingsState.skillLevel || 'beginner').toLowerCase();
        let maxAllowedTier = userTier + 1;

        if (skill === 'intermediate') {
            maxAllowedTier = Math.max(maxAllowedTier, 3);
        } else if (skill === 'advanced') {
            maxAllowedTier = Math.max(maxAllowedTier, 5);
        } else if (skill === 'fluent') {
            return false;
        }

        return tier > maxAllowedTier;
    }

    async function setActiveTheme(themeId: string) {
        playTap();
        try {
            await invoke('set_active_theme', { language: settingsState.targetLanguage, themeId });
            activeThemeId = themeId;
            toast.success('Active study theme updated!');
        } catch {
            activeThemeId = themeId;
            toast.success('Focus theme selected!');
        }
    }

    function calculateProgress(tierLevel: number) {
        if (tierLevel < userTier) return 100;
        if (tierLevel > userTier) return 0;

        const currentTierThreshold = XP_THRESHOLDS[tierLevel as keyof typeof XP_THRESHOLDS] || 0;
        const nextTierThreshold = XP_THRESHOLDS[(tierLevel + 1) as keyof typeof XP_THRESHOLDS] || currentTierThreshold + 100000;

        const xpInCurrentTier = totalXp - currentTierThreshold;
        const xpNeeded = nextTierThreshold - currentTierThreshold;

        return Math.min(100, Math.max(0, (xpInCurrentTier / xpNeeded) * 100));
    }
</script>

<div class="w-full max-w-6xl mx-auto p-4 md:p-8 flex flex-col gap-6 pb-16">
    <!-- Header -->
    <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[var(--border-subtle)] pb-5">
        <div>
            <div class="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-[var(--accent)] mb-1">
                <MapIcon class="w-3.5 h-3.5" />
                <span>{langMeta.flag} {settingsState.targetLanguage || 'French'} Curriculum</span>
            </div>
            <h1 class="font-display text-3xl md:text-4xl font-bold text-[var(--text-primary)]">
                Thematic Skill Map
            </h1>
            <p class="text-xs sm:text-sm text-[var(--text-muted)] mt-1">
                Choose an active focus theme to steer your Journal stories, Roleplay, and Dash challenges.
            </p>
        </div>

        <div class="pv-card px-5 py-3 rounded-2xl flex items-center gap-3 self-start">
            <Sparkles class="w-4 h-4 text-[var(--accent)]" />
            <div>
                <div class="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">Curriculum XP</div>
                <div class="text-base font-extrabold text-[var(--accent)] tabular-nums">{totalXp.toLocaleString()} XP</div>
            </div>
        </div>
    </div>

    {#if isLoading}
        <div class="flex-1 flex items-center justify-center py-24">
            <div class="w-10 h-10 border-4 border-[var(--accent)] border-t-transparent rounded-full animate-spin"></div>
        </div>
    {:else}
        <div class="flex flex-col gap-6 relative before:content-[''] before:hidden sm:before:block before:absolute before:left-8 before:top-6 before:bottom-6 before:w-0.5 before:bg-[var(--border-subtle)] w-full">
            {#each CURRICULUM_TIERS as tier}
                {@const locked = isLocked(tier.level)}
                {@const isCurrent = tier.level === userTier}
                <div class="flex items-start gap-4 md:gap-6 relative z-10 w-full">
                    <!-- Milestone Node -->
                    <div class="hidden sm:flex w-16 shrink-0 flex-col items-center gap-1.5 pt-2">
                        <div
                            class="w-14 h-14 rounded-2xl border-2 flex items-center justify-center text-lg font-extrabold transition-all {locked
                                ? 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-muted)]'
                                : tier.color + ' border-white/25 text-white shadow-lg'}"
                        >
                            {#if locked}
                                <Lock class="w-5 h-5" />
                            {:else}
                                {tier.level}
                            {/if}
                        </div>
                        <span class="text-[11px] font-extrabold uppercase tracking-wider {locked ? 'text-[var(--text-muted)]' : 'text-[var(--text-secondary)]'}">
                            {tier.cefr}
                        </span>
                    </div>

                    <!-- Tier Card -->
                    <div class="flex-1 min-w-0 pv-card rounded-3xl p-5 sm:p-6 space-y-5 {locked ? 'opacity-55' : ''}">
                        <div class="flex flex-col sm:flex-row justify-between items-start gap-3">
                            <div>
                                <div class="flex items-center gap-2">
                                    <span class="sm:hidden px-2 py-0.5 rounded-lg text-[10px] font-bold bg-[var(--bg-elevated)] text-[var(--accent)]">
                                        Tier {tier.level} · {tier.cefr}
                                    </span>
                                    <h2 class="font-display text-2xl font-bold text-[var(--text-primary)]">{tier.name}</h2>
                                </div>
                                <p class="text-sm text-[var(--text-muted)] mt-0.5">{tier.description}</p>
                            </div>

                            {#if locked}
                                <span class="px-3 py-1 rounded-full text-xs font-bold bg-[var(--bg-elevated)] text-[var(--text-muted)] border border-[var(--border-subtle)] inline-flex items-center gap-1.5">
                                    <Lock class="w-3 h-3" />
                                    Locked
                                </span>
                            {:else if isCurrent}
                                <span class="px-3 py-1 rounded-full text-xs font-bold bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent-border)] inline-flex items-center gap-1.5">
                                    <Compass class="w-3.5 h-3.5" />
                                    Current Stage
                                </span>
                            {/if}
                        </div>

                        {#if !locked}
                            {#if isCurrent}
                                <div class="space-y-1">
                                    <div class="flex justify-between text-[11px] font-bold text-[var(--text-muted)]">
                                        <span>Stage Progress</span>
                                        <span>{Math.round(calculateProgress(tier.level))}%</span>
                                    </div>
                                    <div class="w-full bg-[var(--bg-subtle)] rounded-full h-2 overflow-hidden">
                                        <div
                                            class="bg-gradient-to-r from-amber-400 to-orange-400 h-2 rounded-full transition-all duration-700"
                                            style="width: {calculateProgress(tier.level)}%"
                                        ></div>
                                    </div>
                                </div>
                            {/if}

                            <div class="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                                {#each tier.themes as theme}
                                    {@const active = activeThemeId === theme.id}
                                    {@const expanded = expandedThemeId === theme.id}
                                    <div
                                        class="rounded-2xl border p-4 transition-all {active
                                            ? 'bg-[var(--accent-soft)] border-[var(--accent-border)]'
                                            : 'bg-[var(--bg-elevated)]/65 border-[var(--border-subtle)] hover:border-[var(--border-strong)]'}"
                                    >
                                        <div class="flex items-start justify-between gap-2">
                                            <button
                                                type="button"
                                                onclick={() => setActiveTheme(theme.id)}
                                                class="text-left flex-1"
                                            >
                                                <div class="flex items-center gap-2">
                                                    <h3 class="font-bold text-sm sm:text-base {active ? 'text-[var(--accent)]' : 'text-[var(--text-primary)]'}">
                                                        {theme.name}
                                                    </h3>
                                                    {#if active}
                                                        <span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-[var(--accent)] text-[var(--accent-fg)]">
                                                            Active
                                                        </span>
                                                    {/if}
                                                </div>
                                                <p class="text-xs text-[var(--text-muted)] mt-1 leading-relaxed">{theme.description}</p>
                                            </button>

                                            <button
                                                type="button"
                                                onclick={() => {
                                                    playTap();
                                                    expandedThemeId = expanded ? null : theme.id;
                                                }}
                                                class="p-1.5 rounded-lg bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                                                title="Preview topics"
                                            >
                                                <ChevronDown class="w-4 h-4 transition-transform {expanded ? 'rotate-180' : ''}" />
                                            </button>
                                        </div>

                                        {#if expanded}
                                            <ul class="mt-3 pt-3 border-t border-[var(--border-subtle)] space-y-1.5 text-xs text-[var(--text-secondary)]">
                                                {#each theme.subthemes.slice(0, 6) as sub}
                                                    <li class="flex items-start gap-2">
                                                        <span class="text-[var(--accent)] mt-0.5">•</span>
                                                        <span>{sub}</span>
                                                    </li>
                                                {/each}
                                            </ul>
                                        {/if}
                                    </div>
                                {/each}
                            </div>

                            <div class="pt-4 border-t border-[var(--border-subtle)] flex flex-wrap gap-2.5">
                                <a href="/avatar" onclick={() => playTap()} class="pv-btn-secondary px-4 py-2 rounded-xl text-xs inline-flex items-center gap-1.5">
                                    <Bot class="w-3.5 h-3.5 text-[var(--violet)]" />
                                    <span>Roleplay Topic</span>
                                </a>
                                <a href="/journal" onclick={() => playTap()} class="pv-btn-secondary px-4 py-2 rounded-xl text-xs inline-flex items-center gap-1.5">
                                    <BookOpen class="w-3.5 h-3.5 text-[var(--accent)]" />
                                    <span>Practice Journal</span>
                                </a>
                                <a href="/conjugator" onclick={() => playTap()} class="pv-btn-secondary px-4 py-2 rounded-xl text-xs inline-flex items-center gap-1.5">
                                    <Brain class="w-3.5 h-3.5 text-[var(--sky)]" />
                                    <span>Drill Verbs</span>
                                </a>
                            </div>
                        {/if}
                    </div>
                </div>
            {/each}
        </div>
    {/if}
</div>
