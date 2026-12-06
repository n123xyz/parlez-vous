<script lang="ts">
    import { onMount, onDestroy } from 'svelte';
    import { invoke, convertFileSrc } from '@tauri-apps/api/core';
    import { settingsState, loadSettings } from '$lib/state/settings.svelte.ts';
    import { awardXP } from '$lib/state/progress.svelte.ts';
    import { getLanguageMeta } from '$lib/data/languageContent';
    import { playTap, playCelebration } from '$lib/services/sound';
    import toast from 'svelte-french-toast';
    import { timeTracker } from '$lib/state/timeTracker.svelte.ts';
    import { marked } from 'marked';
    import { Eye, Upload, RefreshCw, Sparkles, CheckCircle2 } from 'lucide-svelte';

    let userDescription = $state('');
    let isGrading = $state(false);
    let feedback = $state<any>(null);
    let selectedImageUri = $state<string | null>(null);
    let displayImageUrl = $state<string | null>(null);
    let isDragging = $state(false);

    let langMeta = $derived(getLanguageMeta(settingsState.targetLanguage));
    let wordCount = $derived(userDescription.trim() ? userDescription.trim().split(/\s+/).length : 0);

    onMount(async () => {
        await loadSettings();
        timeTracker.startTracking();
    });

    onDestroy(() => {
        timeTracker.flushTime();
        timeTracker.stopTracking();
    });

    function loadFile(file: File) {
        if (!file.type.startsWith('image/')) {
            toast.error('Please pick an image file.');
            return;
        }
        displayImageUrl = URL.createObjectURL(file);
        const reader = new FileReader();
        reader.onloadend = () => {
            selectedImageUri = reader.result as string;
            toast.success('Photo loaded — describe what you see!');
            feedback = null;
            userDescription = '';
        };
        reader.readAsDataURL(file);
    }

    async function pickImage() {
        playTap();
        try {
            const isAndroid = /Android/i.test(navigator.userAgent);
            if (isAndroid) {
                toast.success('Opening system gallery...');
                const response: any = await invoke('plugin:litert|pick_gallery_image');
                const imagePath = response.path;
                if (imagePath) {
                    selectedImageUri = imagePath;
                    displayImageUrl = convertFileSrc(imagePath);
                    toast.success('Image selected!');
                    feedback = null;
                    userDescription = '';
                }
            } else {
                const fileInput = document.createElement('input');
                fileInput.type = 'file';
                fileInput.accept = 'image/*';
                fileInput.onchange = (e) => {
                    const file = (e.target as HTMLInputElement).files?.[0];
                    if (file) loadFile(file);
                };
                fileInput.click();
            }
        } catch (e) {
            if (e !== 'Image selection cancelled by user') {
                toast.error('Failed to select image: ' + String(e));
            }
        }
    }

    function handleDrop(e: DragEvent) {
        e.preventDefault();
        isDragging = false;
        const file = e.dataTransfer?.files?.[0];
        if (file) loadFile(file);
    }

    function handlePaste(e: ClipboardEvent) {
        const items = e.clipboardData?.items;
        if (!items) return;
        for (const item of items) {
            if (item.type.startsWith('image/')) {
                const file = item.getAsFile();
                if (file) {
                    loadFile(file);
                    break;
                }
            }
        }
    }

    async function submitDescription() {
        if (!userDescription.trim() || !selectedImageUri) return;
        playTap();
        isGrading = true;
        try {
            const prompt = `I am practicing ${settingsState.targetLanguage}. I am describing the attached image. 
            Here is my description: "${userDescription}".
            Please correct my grammar and tell me if I successfully described the visual contents.`;

            const response: any = await invoke('chat_with_avatar', {
                history: [{ role: 'user', content: prompt }],
                model: settingsState.activeModel,
                language: settingsState.targetLanguage,
                activeTextbook: null,
                activePage: null,
                activeTheme: null,
                activeSubtheme: null,
                audioBase64: null,
                imageUri: selectedImageUri,
                roleplayScenario: null
            });

            feedback = {
                correction: response.idealized_correction,
                comment: response.response
            };
            awardXP(25, 'vision', 'Visual Immersion');
            playCelebration();
        } catch (e) {
            toast.error('Grading failed: ' + e);
        } finally {
            isGrading = false;
        }
    }

    function resetTask() {
        playTap();
        selectedImageUri = null;
        displayImageUrl = null;
        userDescription = '';
        feedback = null;
    }
</script>

<svelte:window onpaste={handlePaste} />

<div class="max-w-5xl w-full mx-auto p-4 md:p-8 flex flex-col gap-6 pb-12">
    <div class="border-b border-[var(--border-subtle)] pb-5">
        <div class="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-[var(--accent)] mb-1">
            <Eye class="w-3.5 h-3.5" />
            <span>{langMeta.flag} {settingsState.targetLanguage || 'French'} Visual Studio</span>
        </div>
        <h1 class="font-display text-3xl md:text-4xl font-bold text-[var(--text-primary)]">Describe the Scene</h1>
        <p class="text-xs sm:text-sm text-[var(--text-muted)] mt-1">
            Drop, paste (<kbd class="px-1.5 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)] font-mono-code text-[11px]">Ctrl+V</kbd>), or pick any photo and describe it in {settingsState.targetLanguage || 'your target language'}.
        </p>
    </div>

    <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <!-- Photo Dropzone -->
        <div class="pv-card rounded-3xl p-4 flex flex-col min-h-[380px]">
            <!-- svelte-ignore a11y_click_events_have_key_events -->
            <!-- svelte-ignore a11y_no_static_element_interactions -->
            <div
                class="flex-1 rounded-2xl overflow-hidden bg-[var(--bg-elevated)] flex items-center justify-center border-2 transition-all relative {displayImageUrl
                    ? 'border-[var(--border-subtle)]'
                    : isDragging
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                        : 'border-dashed border-[var(--border-strong)] hover:border-[var(--accent-border)] cursor-pointer'}"
                onclick={() => { if (!displayImageUrl) pickImage(); }}
                ondragover={(e) => { e.preventDefault(); isDragging = true; }}
                ondragleave={() => (isDragging = false)}
                ondrop={handleDrop}
            >
                {#if displayImageUrl}
                    <img src={displayImageUrl} alt="Selected scene" class="w-full h-full object-cover" />
                    <button
                        type="button"
                        class="absolute top-3 right-3 p-2.5 bg-black/65 hover:bg-black/85 rounded-xl text-white backdrop-blur-md transition-colors"
                        onclick={(e) => { e.stopPropagation(); pickImage(); }}
                        title="Change Image"
                    >
                        <RefreshCw class="w-4 h-4" />
                    </button>
                {:else}
                    <div class="text-center p-8 space-y-3">
                        <div class="w-16 h-16 mx-auto rounded-2xl bg-[var(--violet-soft)] text-[var(--violet)] flex items-center justify-center">
                            <Upload class="w-7 h-7" />
                        </div>
                        <div>
                            <h3 class="font-display text-xl font-bold text-[var(--text-primary)]">Drop or Select a Photo</h3>
                            <p class="text-xs text-[var(--text-muted)] mt-1">Click to browse, drag & drop, or paste an image from clipboard</p>
                        </div>
                    </div>
                {/if}
            </div>
        </div>

        <!-- Description & AI Feedback -->
        <div class="flex flex-col gap-5">
            <div class="pv-card rounded-3xl p-6 flex-1 flex flex-col gap-4 {displayImageUrl ? '' : 'opacity-60 pointer-events-none'}">
                <div class="flex items-center justify-between">
                    <label for="desc" class="text-xs font-bold tracking-widest text-[var(--text-muted)] uppercase">
                        Your Description
                    </label>
                    <span class="text-xs font-semibold text-[var(--text-muted)] tabular-nums">{wordCount} words</span>
                </div>

                <textarea
                    id="desc"
                    bind:value={userDescription}
                    rows="7"
                    class="pv-input w-full flex-1 rounded-2xl p-4 text-sm sm:text-base resize-none leading-relaxed"
                    placeholder="What colors, objects, people, or mood do you notice?"
                ></textarea>

                {#if langMeta.accentKeys.length > 0}
                    <div class="flex flex-wrap gap-1.5">
                        {#each langMeta.accentKeys as ch}
                            <button
                                type="button"
                                onclick={() => { playTap(); userDescription += ch; }}
                                class="px-2.5 py-1 rounded-lg bg-[var(--bg-elevated)] hover:border-[var(--accent-border)] border border-[var(--border-subtle)] text-xs font-bold text-[var(--text-primary)]"
                            >
                                {ch}
                            </button>
                        {/each}
                    </div>
                {/if}

                {#if !feedback}
                    <button
                        type="button"
                        onclick={submitDescription}
                        disabled={isGrading || !userDescription.trim() || !selectedImageUri}
                        class="pv-btn-primary w-full py-3.5 rounded-2xl text-sm inline-flex items-center justify-center gap-2 disabled:opacity-50"
                    >
                        <Sparkles class="w-4 h-4" />
                        <span>{isGrading ? 'Analyzing photo & grammar...' : 'Submit for Review (+25 XP)'}</span>
                    </button>
                {/if}
            </div>

            {#if feedback}
                <div class="pv-card rounded-3xl p-6 space-y-4 pv-pop-in border-[var(--accent-border)]">
                    <div class="flex items-center gap-2 text-xs font-extrabold tracking-widest text-[var(--mint)] uppercase">
                        <CheckCircle2 class="w-4 h-4" />
                        <span>AI Review</span>
                    </div>

                    {#if feedback.correction && feedback.correction !== 'null'}
                        <div class="bg-[var(--bg-elevated)] p-4 rounded-2xl border border-[var(--border-subtle)] space-y-1">
                            <p class="text-[10px] font-bold text-[var(--text-muted)] uppercase tracking-wider">Natural Phrasing</p>
                            <p class="font-display text-base font-bold text-[var(--text-primary)]">{feedback.correction}</p>
                        </div>
                    {/if}

                    <div class="prose prose-sm max-w-none text-[var(--text-secondary)]">
                        {@html marked.parse(feedback.comment)}
                    </div>

                    <button
                        type="button"
                        onclick={resetTask}
                        class="pv-btn-secondary w-full py-3 rounded-2xl text-sm"
                    >
                        Describe Another Photo
                    </button>
                </div>
            {/if}
        </div>
    </div>
</div>
