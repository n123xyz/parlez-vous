<script lang="ts">
    import SpeedrunGame from '$lib/components/SpeedrunGame.svelte';
    import { codingState, initCodingQueue, popCodingPuzzle, stopCodingQueue } from '$lib/state/coding.svelte';
</script>

<SpeedrunGame
    title="Polyglot Code"
    subtitle="Sharpen syntax fluency and algorithmic instincts with rapid code drills."
    store={codingState}
    initQueue={initCodingQueue}
    popPuzzle={popCodingPuzzle}
    stopQueue={stopCodingQueue}
/>
