<script lang="ts">
	// Ключ події для дій сервера.
	import type { Key } from '#lib/health/types.ts';

	let { of }: { of: Key } = $props();
</script>

<input type="hidden" name="seriesId" value={of.seriesId} />
<input type="hidden" name="keyDate" value={of.keyDate} />
<input type="hidden" name="keyIdx" value={of.keyIdx} />
